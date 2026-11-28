/**
 * @license GPL-3.0-only
 *
 * Every map surface draws the operator's basemap (and an offline field pack)
 * through `BasemapLayer` or `useBasemap`. A component that reaches into the
 * provider catalog directly hard-wires one basemap and ignores the setting, so
 * only `src/components/map/` may name `TILE_PROVIDERS.` entries.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const COMPONENTS_DIR = resolve(__dirname, "../..");
const MAP_DIR = join(COMPONENTS_DIR, "map") + sep;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("basemap everywhere", () => {
  it("no component outside src/components/map references TILE_PROVIDERS entries", () => {
    const offenders = sourceFiles(COMPONENTS_DIR)
      .filter((file) => !file.startsWith(MAP_DIR))
      .filter((file) => readFileSync(file, "utf-8").includes("TILE_PROVIDERS."))
      .map((file) => relative(COMPONENTS_DIR, file));
    expect(offenders).toEqual([]);
  });
});
