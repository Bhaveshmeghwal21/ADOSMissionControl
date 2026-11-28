import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright runs the live end-to-end smokes in `tests/e2e/`. They need a
 * running Mission Control server and a real agent, which an external harness
 * starts and names through the environment (`MC_E2E_URL`, `ADOS_E2E_*`); the
 * Vitest unit run never collects them (it only picks up `*.test.ts`).
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: process.env.MC_E2E_OUTPUT_DIR ?? "test-results/e2e",
  use: {
    baseURL: process.env.MC_E2E_URL ?? "http://127.0.0.1:4000",
    viewport: { width: 1600, height: 1000 },
    colorScheme: "dark",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 1000 } } }],
});
