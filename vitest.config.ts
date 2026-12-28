import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        extends: true,
        test: {
          name: "screens",
          // They act as a person does, and a busy computer takes its time.
          testTimeout: 20_000,
          include: ["tests/unit/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["tests/support/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "contract",
          include: ["tests/contract/**/*.test.ts"],
          environment: "node",
          // The pinned engine itself, which takes from 15 to 35 seconds to start on a busy computer.
          testTimeout: 120_000,
          hookTimeout: 120_000,
        },
      },
      {
        extends: true,
        test: {
          name: "editor",
          // In Edge, whose engine is the one that draws the app's window.
          include: ["tests/editor/**/*.test.ts"],
          environment: "node",
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      include: ["src/**/*.{ts,tsx}", "scripts/**/*.ts"],
      // What only the pinned engine, the built app or a browser can run, which `contract`, `e2e` and
      // `editor` do, the two commands that make the package, and the one that
      // serves the editor by itself.
      exclude: [
        "**/*.d.ts",
        "src/main.tsx",
        "src/shell/**",
        "src/write/editor.ts",
        "src/write/marks.ts",
        "src/write/offering.ts",
        "src/write/values.ts",
        "scripts/map.ts",
        "scripts/pinned-engine.ts",
        "scripts/engine-bundle.ts",
        "scripts/package.ts",
        "scripts/try-editor.ts",
      ],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
