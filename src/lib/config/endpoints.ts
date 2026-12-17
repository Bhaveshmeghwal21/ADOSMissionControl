/**
 * @module config/endpoints
 * @description Public endpoints Mission Control reads without an account:
 * the extension registry and the public API (changelog). Both default to the
 * official registry host and are overridable at build time with
 * `NEXT_PUBLIC_ADOS_REGISTRY_URL`.
 * @license GPL-3.0-only
 */

const REGISTRY_OVERRIDE = process.env.NEXT_PUBLIC_ADOS_REGISTRY_URL?.replace(/\/+$/, "");

/** Base URL of the extension registry (`/v1/plugins`, `/v1/revoked.json`). */
export const OFFICIAL_PLUGIN_REGISTRY_URL = REGISTRY_OVERRIDE || "https://registry.altnautica.com";

/** Base URL of the public read API (`/v1/changelog`). */
export const OFFICIAL_PUBLIC_API_URL = REGISTRY_OVERRIDE || "https://registry.altnautica.com";
