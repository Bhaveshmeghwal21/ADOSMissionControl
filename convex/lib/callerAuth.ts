/**
 * Caller authorization shared by every Convex function in both deployments.
 *
 * Three entry points, one rule each:
 *   - `optionalUser`  queries: the caller's user id, or null for an anonymous
 *                     caller. The query then returns its own empty value.
 *   - `requireUser`   mutations and actions: the caller's user id, or a
 *                     `ConvexError("unauthenticated")`.
 *   - `requireAdmin`  admin-only functions: the caller's admin profile, or
 *                     `ConvexError("unauthenticated")` / `ConvexError("forbidden")`.
 *
 * The error data is a fixed code so a client can branch on
 * `err instanceof ConvexError && err.data === "unauthenticated"` instead of
 * matching message text.
 *
 * @license GPL-3.0-only
 */

import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

/** Any context carrying auth: query, mutation or action. */
type AuthCtx = Parameters<typeof getAuthUserId>[0];

/** The error code an anonymous caller gets from `requireUser`/`requireAdmin`. */
export const UNAUTHENTICATED = "unauthenticated";
/** The error code a signed-in non-admin gets from `requireAdmin`. */
export const FORBIDDEN = "forbidden";

/** The caller's user id, or null when the request carries no valid session. */
export async function optionalUser(ctx: AuthCtx): Promise<Id<"users"> | null> {
  return await getAuthUserId(ctx);
}

/** The caller's user id; throws `ConvexError("unauthenticated")` for an anonymous caller. */
export async function requireUser(ctx: AuthCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError(UNAUTHENTICATED);
  return userId;
}

/**
 * Fetch a profile by userId using .first() instead of .unique().
 * Resilient to duplicate profiles: always returns the oldest (first-created) one.
 * Includes a fallback for the legacy compound userId format (userId|sessionId).
 */
export async function getProfileByUserId(
  ctx: QueryCtx | MutationCtx,
  userId: string,
): Promise<Doc<"profiles"> | null> {
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();
  if (profile) return profile;

  // An INDEXED PREFIX RANGE, not a full-table `.collect()` + `.find()`: this
  // path runs on `getMyProfile`, which is called on every page load and returns
  // null for an anonymous caller, so an unbounded scan of the whole profiles
  // table was reachable without a session. "|" is 0x7C, so the exclusive upper
  // bound is the same prefix with "}" (0x7D): every compound id for this user
  // and nothing else.
  const legacy = await ctx.db
    .query("profiles")
    .withIndex("by_userId", (q) => q.gte("userId", `${userId}|`).lt("userId", `${userId}}`))
    .first();
  return legacy ?? null;
}

/**
 * The caller's admin profile. Throws `ConvexError("unauthenticated")` for an
 * anonymous caller and `ConvexError("forbidden")` for any other role.
 */
export async function requireAdmin(ctx: QueryCtx | MutationCtx): Promise<Doc<"profiles">> {
  const userId = await requireUser(ctx);
  const profile = await getProfileByUserId(ctx, userId);
  if (!profile || profile.role !== "admin") throw new ConvexError(FORBIDDEN);
  return profile;
}
