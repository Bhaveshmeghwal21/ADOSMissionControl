/**
 * The shared caller-authorization helpers and the functions that adopt them.
 *
 * One rule per helper, pinned through the real exported handlers: an
 * anonymous query returns its empty value, an anonymous mutation throws
 * `ConvexError("unauthenticated")`, and an admin-only function refuses a
 * signed-in non-admin with `ConvexError("forbidden")` before it reads any row.
 *
 * @license GPL-3.0-only
 */
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";

import * as cmdPlugins from "../../convex/cmdPlugins";
import * as comments from "../../convex/comments";
import * as contact from "../../convex/contactSubmissions";
import * as profiles from "../../convex/profiles";
import { FORBIDDEN, UNAUTHENTICATED } from "../../convex/lib/callerAuth";
import { invoke, makeCtx } from "./fakeConvexCtx";

const PAGE = { paginationOpts: { numItems: 10, cursor: null } };

async function convexErrorData(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(ConvexError);
    return (err as ConvexError<string>).data;
  }
  throw new Error("expected the call to throw");
}

describe("anonymous callers", () => {
  it("get the empty value from a query", async () => {
    const ctx = makeCtx();
    expect(await invoke(cmdPlugins.listMine, ctx)).toEqual([]);
    expect(await invoke(cmdPlugins.listForDevice, ctx, { deviceId: "d1" })).toEqual([]);
    expect(await invoke(profiles.getMyProfile, ctx)).toBeNull();
    expect(await invoke(profiles.getMyUserId, ctx)).toBeNull();
  });

  it("get ConvexError unauthenticated from a mutation", async () => {
    const ctx = makeCtx();
    expect(
      await convexErrorData(
        invoke(comments.create, ctx, { targetType: "general", targetId: "x", body: "hi" }),
      ),
    ).toBe(UNAUTHENTICATED);
    expect(await convexErrorData(invoke(profiles.updateMyProfile, ctx, {}))).toBe(
      UNAUTHENTICATED,
    );
  });

  it("get ConvexError unauthenticated from an admin list", async () => {
    const ctx = makeCtx();
    expect(await convexErrorData(invoke(contact.list, ctx, PAGE))).toBe(UNAUTHENTICATED);
    expect(await convexErrorData(invoke(profiles.listAll, ctx, PAGE))).toBe(UNAUTHENTICATED);
  });
});

describe("requireAdmin", () => {
  it("refuses a signed-in non-admin with forbidden", async () => {
    const ctx = makeCtx({ subject: "user_bob|session_1" });
    ctx.db.seed("profiles", [{ userId: "user_bob", role: "pending" }]);
    expect(await convexErrorData(invoke(contact.list, ctx, PAGE))).toBe(FORBIDDEN);
    expect(await convexErrorData(invoke(profiles.listAll, ctx, PAGE))).toBe(FORBIDDEN);
  });
});

describe("cmdPlugins.listForDevice", () => {
  it("returns only the caller's installs on that device, with granted capabilities", async () => {
    const ctx = makeCtx({ subject: "user_alice|session_1" });
    const [mine, , ] = ctx.db.seed("cmd_pluginInstalls", [
      { userId: "user_alice", droneId: "d1", pluginId: "com.example.a" },
      { userId: "user_bob", droneId: "d1", pluginId: "com.example.b" },
      { userId: "user_alice", droneId: "d2", pluginId: "com.example.c" },
    ]);
    ctx.db.seed("cmd_pluginPermissions", [
      { pluginInstallId: mine._id, permissionId: "telemetry.read", granted: true },
      { pluginInstallId: mine._id, permissionId: "command.send", granted: false },
    ]);

    const rows = (await invoke(cmdPlugins.listForDevice, ctx, { deviceId: "d1" })) as Array<{
      pluginId: string;
      grantedCapabilities: string[];
    }>;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      pluginId: "com.example.a",
      grantedCapabilities: ["telemetry.read"],
    });
  });
});
