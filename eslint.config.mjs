import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

// Raw reads of the telemetry store's `_version`. The store shows the selected
// drone's record; surfaces re-render on the rings they read through
// `useRingStamp(field)` / `useTelemetryLatest(field)`, or on the whole store
// through `useTelemetryVersion()` (src/hooks/use-telemetry-latest.ts).
const TELEMETRY_VERSION_MESSAGE =
  "Do not read the telemetry store's _version directly. Use useRingStamp(field), useTelemetryLatest(field) or useTelemetryVersion() from src/hooks/use-telemetry-latest.ts.";
const TELEMETRY_VERSION_SYNTAX = [
  {
    selector: "CallExpression[callee.name='useTelemetryStore'] MemberExpression[property.name='_version']",
    message: TELEMETRY_VERSION_MESSAGE,
  },
  {
    selector: "CallExpression[callee.object.name='useTelemetryStore'] MemberExpression[property.name='_version']",
    message: TELEMETRY_VERSION_MESSAGE,
  },
  {
    selector: "MemberExpression[property.name='_version'][object.callee.object.name='useTelemetryStore']",
    message: TELEMETRY_VERSION_MESSAGE,
  },
];
// Files that own the version: the stores, the two telemetry hooks, and tests.
const TELEMETRY_VERSION_OWNERS = [
  "src/stores/**",
  "src/hooks/use-telemetry-latest.ts",
  "src/hooks/use-throttled-telemetry-version.ts",
  "src/**/__tests__/**",
];
const CONCURRENT_SYNTAX = [
  {
    selector:
      "CallExpression[callee.property.name=/^(startTransition|useDeferredValue)$/]",
    message:
      "Concurrent features do not converge on a continuously-mutating telemetry value. Coalesce with the rAF version bump in src/stores/telemetry-store.ts instead.",
  },
  {
    selector: "CallExpression[callee.name='useTransition']",
    message:
      "useTransition on a telemetry surface schedules a Transition per tick, which useSyncExternalStore then restarts as a blocking update. Coalesce with the rAF version bump in src/stores/telemetry-store.ts instead.",
  },
];
const TELEMETRY_SURFACES = [
  "src/stores/**/*.{ts,tsx}",
  "src/hooks/**/*.{ts,tsx}",
  "src/components/cockpit/**/*.{ts,tsx}",
  "src/components/hud/**/*.{ts,tsx}",
  "src/components/flight/**/*.{ts,tsx}",
  "src/components/indicators/**/*.{ts,tsx}",
  "src/components/vision/**/*.{ts,tsx}",
];

// The demo tree loads only through `loadDemo` / `useDemoModule`
// (src/lib/demo/load.ts), so a production bundle never carries it. Type-only
// imports are erased at build and stay allowed.
const MOCK_IMPORT_PATTERN = {
  group: ["@/mock", "@/mock/*"],
  allowTypeImports: true,
  message:
    "Load demo code through loadDemo or useDemoModule (src/lib/demo/load.ts); a static @/mock import puts the mock tree in production chunks.",
};
const DEMO_TREE = ["src/mock/**", "src/lib/demo/**", "src/**/__tests__/**"];
const CONCURRENT_IMPORT_PATH = {
  name: "react",
  importNames: ["useDeferredValue", "startTransition"],
  message:
    "Concurrent features do not converge on a continuously-mutating telemetry value: useDeferredValue restarts its background render on every tick and startTransition forces a blocking re-commit through useSyncExternalStore. Coalesce with the rAF version bump in src/stores/telemetry-store.ts instead. If this is bursty user-initiated work rather than telemetry, put it outside these directories.",
};

// `src/lib` and `src/stores` sit below the UI: a component may import them,
// never the other way round. Shared logic a component file holds moves down
// into `src/lib` (or `src/stores` for a store) before a lower layer uses it.
const COMPONENTS_IMPORT_PATTERN = {
  group: ["@/components", "@/components/*"],
  message:
    "src/lib and src/stores may not import @/components. Move the shared code into src/lib (or src/stores for a store).",
};
const LOWER_LAYERS = ["src/lib/**/*.{ts,tsx}", "src/stores/**/*.{ts,tsx}"];

// Flat config keeps only the last matching block's options for a rule, so
// every block that sets `no-restricted-syntax` or `no-restricted-imports`
// carries the full list for its files.
const eslintConfig = [
  ...nextCoreWebVitals,
  {
    ignores: [
      "convex/_generated/**",
      "convex-tutorial/**",
      "coverage/**",
      "release/**",
      // Vendored, minified third-party bundles copied into public/ at build
      // time. They are not our source and trip rules-of-hooks on their own
      // minified identifiers, so linting them is noise.
      "public/cesium/**",
      // Vector basemap fonts, sprites and the copied MapLibre worker
      // (scripts/fetch-basemap-assets.mjs).
      "public/basemap-assets/**",
    ],
  },
  {
    // A rule moves from warn to error once its warning count reaches zero.
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "error",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/static-components": "warn",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: DEMO_TREE,
    rules: {
      "no-restricted-imports": ["error", { patterns: [MOCK_IMPORT_PATTERN] }],
    },
  },
  {
    files: LOWER_LAYERS,
    ignores: DEMO_TREE,
    rules: {
      "no-restricted-imports": ["error", { patterns: [MOCK_IMPORT_PATTERN, COMPONENTS_IMPORT_PATTERN] }],
    },
  },
  {
    files: ["src/lib/demo/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [COMPONENTS_IMPORT_PATTERN] }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: TELEMETRY_VERSION_OWNERS,
    rules: {
      "no-restricted-syntax": ["error", ...TELEMETRY_VERSION_SYNTAX],
    },
  },
  {
    // The protocol layer receives what it needs from the application through
    // `ProtocolEnv` (src/lib/protocol/env.ts); it never reaches into a store.
    files: ["src/lib/protocol/**/*.{ts,tsx}"],
    ignores: ["src/lib/protocol/**/__tests__/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/stores/*", "@/stores"], message: "lib/protocol may not import stores; take it through ProtocolEnv." },
            MOCK_IMPORT_PATTERN,
            COMPONENTS_IMPORT_PATTERN,
          ],
        },
      ],
    },
  },
  {
    // React's concurrent-render features are wrong for a continuously-mutating
    // telemetry store, not merely unhelpful.
    //
    // `useDeferredValue` never settles on a value that changes every tick: the
    // background render is interruptible and restarts from scratch each time the
    // input moves, so a 35 Hz channel produces an unbounded chain of discarded
    // renders and the deferred value can lag arbitrarily far behind. Wrapping a
    // telemetry write in `startTransition` is worse: `useSyncExternalStore`'s
    // contract has React re-read the snapshot a second time before commit during
    // a Transition and, when the value moved, restart the update as blocking --
    // which over a store that ticks continuously is every tick. The net effect is
    // wasted render passes plus a forced synchronous commit.
    //
    // The right primitive for this data is the rAF-coalesced version bump in
    // `src/stores/telemetry-store.ts`, which collapses every push inside one
    // frame into a single notification. Concurrent features stay legal for
    // genuinely bursty user-initiated work (a typed filter, a mission-plan
    // recompute) -- that is why this restriction is scoped to the live-telemetry
    // surfaces rather than applied app-wide.
    files: TELEMETRY_SURFACES,
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [CONCURRENT_IMPORT_PATH], patterns: [MOCK_IMPORT_PATTERN] },
      ],
      "no-restricted-syntax": ["error", ...CONCURRENT_SYNTAX, ...TELEMETRY_VERSION_SYNTAX],
    },
  },
  {
    // Stores are a telemetry surface and a lower layer: both bans.
    files: ["src/stores/**/*.{ts,tsx}"],
    ignores: ["src/**/__tests__/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [CONCURRENT_IMPORT_PATH], patterns: [MOCK_IMPORT_PATTERN, COMPONENTS_IMPORT_PATTERN] },
      ],
    },
  },
  {
    // Inside the telemetry surfaces, the files that own the version keep only
    // the concurrency ban.
    files: [
      "src/stores/**/*.{ts,tsx}",
      "src/hooks/use-telemetry-latest.ts",
      "src/hooks/use-throttled-telemetry-version.ts",
      "src/hooks/**/__tests__/**/*.{ts,tsx}",
      "src/components/{cockpit,hud,flight,indicators,vision}/**/__tests__/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...CONCURRENT_SYNTAX],
    },
  },
  {
    // Tests on the telemetry surfaces keep the concurrency import ban and may
    // import the demo tree.
    files: [
      "src/stores/**/__tests__/**/*.{ts,tsx}",
      "src/hooks/**/__tests__/**/*.{ts,tsx}",
      "src/components/{cockpit,hud,flight,indicators,vision}/**/__tests__/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": ["error", { paths: [CONCURRENT_IMPORT_PATH] }],
    },
  },
  {
    // FC parameter panels save to RAM and commit to flash through
    // `useParamPanelActions` (src/hooks/use-param-panel-actions.ts), which owns
    // the in-flight flags in try/finally, joins a second flash press to the one
    // in flight, and reports the result. A hand-rolled `await saveAllToRam()`
    // or `await commitToFlash()` in a panel loses all three. The listed files
    // drive calibration or flight-mode writes with their own sequencing.
    files: ["src/components/fc/**/*.{ts,tsx}"],
    ignores: [
      "src/components/fc/**/__tests__/**",
      "src/components/fc/calibration/CompassPreflightChecks.tsx",
      "src/components/fc/calibration/useCalibrationEngine.ts",
      "src/components/fc/flight-modes/use-flight-mode-params.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...TELEMETRY_VERSION_SYNTAX,
        {
          selector:
            "AwaitExpression > CallExpression[callee.property.name=/^(saveAllToRam|commitToFlash)$/]",
          message:
            "Save and flash FC parameters through useParamPanelActions (src/hooks/use-param-panel-actions.ts); it owns the in-flight flags, flash dedupe and result toasts.",
        },
        {
          selector: "AwaitExpression > CallExpression[callee.name=/^(saveAllToRam|commitToFlash)$/]",
          message:
            "Save and flash FC parameters through useParamPanelActions (src/hooks/use-param-panel-actions.ts); it owns the in-flight flags, flash dedupe and result toasts.",
        },
      ],
    },
  },
  {
    // Test files mount throwaway stub components (icon and child mocks) that
    // never reach a real render tree, so a missing display name is harmless.
    files: ["tests/**/*.{ts,tsx}", "src/**/__tests__/**/*.{ts,tsx}"],
    rules: {
      "react/display-name": "off",
    },
  },
];

export default eslintConfig;
