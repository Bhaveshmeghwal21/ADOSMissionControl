/**
 * @module cmdPlugins
 * @description Plugin registry for the GCS plugin host.
 *
 * Four tables back this module: `cmd_pluginInstalls`,
 * `cmd_pluginPermissions`, `cmd_pluginEvents`, `cmd_pluginBundles`. Every row is scoped to
 * the authenticated user. The Settings -> Plugins page reads these
 * for its list, detail, permissions, and events tabs; the install
 * dialog writes them on operator approval.
 *
 * Capability gates run on the GCS bridge in `src/lib/plugins/bridge.ts`.
 * This module only persists state. Plugin code never sees these
 * functions; they are operator-facing.
 *
 * @license GPL-3.0-only
 */

import { v } from "convex/values";
import { action, mutation, query, type QueryCtx } from "./_generated/server";
import { optionalUser, requireUser } from "./lib/callerAuth";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import {
  statusValidator,
  eventTypeValidator,
  severityValidator,
} from "./cmdPluginsValidators";
import {
  deleteInstallTree,
  logLifecycleEvent,
  recordInstallArgs,
  recordInstallFor,
} from "./lib/pluginInstalls";
import { grantPermissionFor, revokePermissionFor } from "./lib/pluginPermissions";

// ──────────────────────────────────────────────────────────────
// Queries
// ──────────────────────────────────────────────────────────────

/** List every plugin install for the authenticated user. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    return await ctx.db
      .query("cmd_pluginInstalls")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
  },
});

/**
 * Granted permission ids per install, read for every install concurrently
 * (one indexed read each, issued together) rather than one after another.
 */
async function grantedCapabilitiesOf(
  ctx: QueryCtx,
  installs: readonly Doc<"cmd_pluginInstalls">[],
): Promise<string[][]> {
  return await Promise.all(
    installs.map(async (install) => {
      const perms = await ctx.db
        .query("cmd_pluginPermissions")
        .withIndex("by_install", (q) => q.eq("pluginInstallId", install._id))
        .collect();
      return perms.filter((p) => p.granted).map((p) => p.permissionId);
    }),
  );
}

/**
 * Installs bound to one drone, scoped to the authenticated user. Each row is
 * returned raw (so its denormalized `flightSkills` / `targetActions` ride
 * along) plus a derived `grantedCapabilities` array — the granted permission
 * ids — so the cockpit Skill Bar hook can gate a plugin skill on
 * `ui.slot.flight-skill` exactly as the local-first path does.
 */
export const listForDevice = query({
  args: { deviceId: v.string() },
  handler: async (ctx, { deviceId }) => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    const mine = await ctx.db
      .query("cmd_pluginInstalls")
      .withIndex("by_user_drone_plugin", (q) =>
        q.eq("userId", userId).eq("droneId", deviceId),
      )
      .collect();
    const caps = await grantedCapabilitiesOf(ctx, mine);
    return mine.map((install, i) => ({ ...install, grantedCapabilities: caps[i] }));
  },
});

/** One install by id, scoped to the authenticated user. */
export const getInstall = query({
  args: { id: v.id("cmd_pluginInstalls") },
  handler: async (
    ctx,
    { id },
  ): Promise<Doc<"cmd_pluginInstalls"> | null> => {
    const userId = await optionalUser(ctx);
    if (!userId) return null;
    const row = await ctx.db.get(id);
    if (!row || row.userId !== userId) return null;
    return row;
  },
});

/** Permission rows for one install. Empty if caller is not the owner. */
export const listPermissionsForInstall = query({
  args: { installId: v.id("cmd_pluginInstalls") },
  handler: async (
    ctx,
    { installId },
  ): Promise<Doc<"cmd_pluginPermissions">[]> => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) return [];
    return await ctx.db
      .query("cmd_pluginPermissions")
      .withIndex("by_install", (q) => q.eq("pluginInstallId", installId))
      .collect();
  },
});

/** Fetch one install with its permission rows in a single round trip. */
export const getInstallWithPermissions = query({
  args: { installId: v.id("cmd_pluginInstalls") },
  handler: async (ctx, { installId }) => {
    const userId = await optionalUser(ctx);
    if (!userId) return null;
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) return null;
    const permissions = await ctx.db
      .query("cmd_pluginPermissions")
      .withIndex("by_install", (q) => q.eq("pluginInstallId", installId))
      .collect();
    return { install, permissions };
  },
});

/**
 * Short-lived signed URL for a plugin's GCS bundle blob, owner-gated. The
 * contribution producer fetches this, turns it into a blob URL, and mounts
 * the iframe at a null origin. Null when the install has no GCS bundle or
 * the caller is not the owner.
 */
export const getBundleUrl = query({
  args: { installId: v.id("cmd_pluginInstalls") },
  handler: async (ctx, { installId }): Promise<string | null> => {
    const userId = await optionalUser(ctx);
    if (!userId) return null;
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) return null;
    if (!install.bundleStorageId) return null;
    return await ctx.storage.getUrl(install.bundleStorageId);
  },
});

/**
 * Installs joined with their granted capability ids, denormalized
 * gcs.contributes slots, and a signed bundle URL — the single round trip
 * the contribution producer needs to mount iframes. With `deviceId` set,
 * returns that drone's installs; omitted, returns the user's GCS-only
 * (fleet-wide) installs. Only enabled/running installs that ship a GCS
 * half are returned.
 */
export const listForDeviceWithDetail = query({
  args: { deviceId: v.optional(v.string()) },
  handler: async (ctx, { deviceId }) => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    // deviceId omitted selects the GCS-only installs (no droneId).
    const mine = await ctx.db
      .query("cmd_pluginInstalls")
      .withIndex("by_user_drone_plugin", (q) =>
        q.eq("userId", userId).eq("droneId", deviceId || undefined),
      )
      .collect();
    const rows = mine.filter(
      (install) =>
        (install.status === "enabled" || install.status === "running") &&
        install.halves.includes("gcs"),
    );
    const [caps, bundleUrls] = await Promise.all([
      grantedCapabilitiesOf(ctx, rows),
      Promise.all(
        rows.map((install) =>
          install.bundleStorageId ? ctx.storage.getUrl(install.bundleStorageId) : null,
        ),
      ),
    ]);
    return rows.map((install, i) => ({
      installId: install._id,
      pluginId: install.pluginId,
      version: install.version,
      name: install.name,
      grantedCaps: caps[i],
      gcsContributes: install.gcsContributes ?? [],
      gcsIsolation: install.gcsIsolation ?? "iframe",
      gcsParameters: install.gcsParameters ?? [],
      bundleUrl: bundleUrls[i],
    }));
  },
});

/**
 * Recent crash events for the authenticated user, aggregated per install.
 * Used by the global crash banner to alert the operator that a plugin
 * died inside the configured rolling window (default 5 minutes). Returns
 * one entry per crashed install, newest-first by `lastAt`.
 */
export const recentCrashes = query({
  args: { sinceMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    const window = Math.max(args.sinceMs ?? 5 * 60 * 1000, 1);
    const since = Date.now() - window;
    // Walk the user-by-time index newest-first and stop once we cross
    // the window boundary. Cap at 500 events to keep the scan bounded
    // when an install is in a crash loop.
    const events = await ctx.db
      .query("cmd_pluginEvents")
      .withIndex("by_user_created", (q) =>
        q.eq("userId", userId).gte("createdAt", since),
      )
      .order("desc")
      .take(500);
    type Aggregate = {
      installId: Id<"cmd_pluginInstalls">;
      pluginId: string;
      name: string;
      count: number;
      lastAt: number;
    };
    const byInstall = new Map<string, Aggregate>();
    for (const evt of events) {
      if (evt.severity !== "error" || evt.type !== "crashed") continue;
      const key = evt.pluginInstallId as unknown as string;
      const existing = byInstall.get(key);
      if (existing) {
        existing.count += 1;
        if (evt.createdAt > existing.lastAt) existing.lastAt = evt.createdAt;
        continue;
      }
      const install = await ctx.db.get(evt.pluginInstallId);
      if (!install || install.userId !== userId) continue;
      byInstall.set(key, {
        installId: evt.pluginInstallId,
        pluginId: evt.pluginId,
        name: install.name,
        count: 1,
        lastAt: evt.createdAt,
      });
    }
    return Array.from(byInstall.values()).sort((a, b) => b.lastAt - a.lastAt);
  },
});

/** Recent events for one install, newest-first, capped to 200. */
export const recentEvents = query({
  args: {
    installId: v.id("cmd_pluginInstalls"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { installId, limit }) => {
    const userId = await optionalUser(ctx);
    if (!userId) return [];
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) return [];
    const cap = Math.min(Math.max(limit ?? 50, 1), 200);
    return await ctx.db
      .query("cmd_pluginEvents")
      .withIndex("by_install", (q) => q.eq("pluginInstallId", installId))
      .order("desc")
      .take(cap);
  },
});

// ──────────────────────────────────────────────────────────────
// Mutations
// ──────────────────────────────────────────────────────────────

// Largest GCS iframe document the server stores for an install.
const MAX_BUNDLE_BYTES = 8 * 1024 * 1024;

/**
 * Store a GCS iframe bundle for the caller and record that the caller owns it.
 * `recordInstall` only accepts a bundle stored this way by the same user, so an
 * install row can never point `getBundleUrl` at someone else's storage object.
 */
export const storeBundle = action({
  args: { html: v.string() },
  handler: async (ctx, { html }): Promise<Id<"_storage">> => {
    const userId = await requireUser(ctx);
    const blob = new Blob([html], { type: "text/html" });
    if (blob.size > MAX_BUNDLE_BYTES) {
      throw new Error(`bundle exceeds ${MAX_BUNDLE_BYTES} bytes`);
    }
    const storageId = await ctx.storage.store(blob);
    await ctx.runMutation(internal.cmdPluginsMaintenance.recordBundleOwner, { userId, storageId });
    return storageId;
  },
});

/**
 * Record a fresh plugin install. The install dialog calls this AFTER
 * archive verification on the agent or GCS side. Permissions land as
 * `granted=false` rows; the operator approves them through
 * `grantPermission` before the plugin can do anything privileged.
 */
export const recordInstall = mutation({
  args: recordInstallArgs,
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    return await recordInstallFor(ctx, userId, args);
  },
});

/**
 * Approve one declared permission. Throws if the permission was not
 * declared in the manifest at install time, defending against a
 * tampered client that tries to widen scope.
 */
export const grantPermission = mutation({
  args: {
    installId: v.id("cmd_pluginInstalls"),
    permissionId: v.string(),
  },
  handler: async (ctx, { installId, permissionId }) => {
    const userId = await requireUser(ctx);
    return await grantPermissionFor(ctx, userId, installId, permissionId);
  },
});

/** Revoke one previously-granted permission. Required permissions
 * declared in the manifest cannot be revoked piecemeal — the operator
 * has to remove the plugin instead. This preserves the manifest
 * contract: a plugin that declared a perm as required can rely on it
 * being present whenever the install row exists. */
export const revokePermission = mutation({
  args: {
    installId: v.id("cmd_pluginInstalls"),
    permissionId: v.string(),
  },
  handler: async (ctx, { installId, permissionId }) => {
    const userId = await requireUser(ctx);
    await revokePermissionFor(ctx, userId, installId, permissionId);
  },
});

/** Update the install's lifecycle status (enabled/running/disabled/crashed). */
export const setStatus = mutation({
  args: {
    installId: v.id("cmd_pluginInstalls"),
    status: statusValidator,
  },
  handler: async (ctx, { installId, status }) => {
    const userId = await requireUser(ctx);
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) {
      throw new Error("install not found");
    }
    const patch: Partial<Doc<"cmd_pluginInstalls">> = { status };
    if (status === "enabled" || status === "running") {
      patch.enabledAt = Date.now();
    }
    await ctx.db.patch(installId, patch);
    await logLifecycleEvent(ctx, install, status);
  },
});

/** Hard delete: remove the install, its permission rows, and its event log. */
export const removeInstall = mutation({
  args: { installId: v.id("cmd_pluginInstalls") },
  handler: async (ctx, { installId }) => {
    const userId = await requireUser(ctx);
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) {
      throw new Error("install not found");
    }
    await deleteInstallTree(ctx, install);
  },
});

/** Append an operator-supplied event row (notes, manual triage). */
export const recordEvent = mutation({
  args: {
    installId: v.id("cmd_pluginInstalls"),
    type: eventTypeValidator,
    severity: severityValidator,
    message: v.string(),
    payload: v.optional(v.any()),
  },
  handler: async (ctx, { installId, type, severity, message, payload }) => {
    const userId = await requireUser(ctx);
    const install = await ctx.db.get(installId);
    if (!install || install.userId !== userId) {
      throw new Error("install not found");
    }
    return await ctx.db.insert("cmd_pluginEvents", {
      userId,
      pluginInstallId: installId,
      pluginId: install.pluginId,
      type,
      severity,
      message,
      payload,
      createdAt: Date.now(),
    });
  },
});
