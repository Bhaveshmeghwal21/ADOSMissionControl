/**
 * The install dialog's file gate: an unsigned archive is refused before the
 * review stage unless Developer mode is on.
 *
 * @license GPL-3.0-only
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import JSZip from "jszip";

import { renderWithIntl } from "../../../../tests/helpers/intl-wrapper";

// The persisted stores capture localStorage at import; install a working one
// before they load.
vi.hoisted(() => {
  const map = new Map<string, string>();
  const storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

vi.mock("convex/react", () => ({
  useAction: () => vi.fn(),
  useMutation: () => vi.fn(),
  useQuery: () => undefined,
  useConvex: () => undefined,
}));
vi.mock("@/hooks/use-convex-available", () => ({ useConvexAvailable: () => true }));

import { PluginInstallDialog } from "@/components/plugins/PluginInstallDialog";
import { UNSIGNED_REFUSAL } from "@/lib/plugins/archive-signature";
import { useSettingsStore } from "@/stores/settings-store";

async function unsignedArchive(): Promise<File> {
  const zip = new JSZip();
  zip.file(
    "manifest.yaml",
    "id: com.example.devbuild\nversion: 0.1.0\nname: Dev Build Probe\n",
  );
  zip.file("gcs/plugin.bundle.js", "export const x = 1;");
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  return new File([bytes], "dev.adosplug", { type: "application/zip" });
}

async function pickFile() {
  renderWithIntl(
    <PluginInstallDialog open onClose={() => {}} targetDevice={null} />,
  );
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [await unsignedArchive()] } });
}

afterEach(() => {
  useSettingsStore.setState({ pluginDeveloperMode: false });
});

describe("install dialog unsigned gate", () => {
  it("refuses an unsigned archive while Developer mode is off", async () => {
    useSettingsStore.setState({ pluginDeveloperMode: false });
    await pickFile();
    expect(await screen.findByText(UNSIGNED_REFUSAL)).toBeTruthy();
  });

  it("opens the review for an unsigned archive with Developer mode on", async () => {
    useSettingsStore.setState({ pluginDeveloperMode: true });
    await pickFile();
    await waitFor(() =>
      expect(screen.getAllByText(/Dev Build Probe/).length).toBeGreaterThan(0),
    );
    expect(screen.queryByText(UNSIGNED_REFUSAL)).toBeNull();
  });
});
