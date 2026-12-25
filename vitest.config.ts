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
    ],
    coverage: {
      include: ["src/**/*.{ts,tsx}", "scripts/**/*.ts"],
      // What only the pinned engine or the built app can run, which `contract` and `e2e` do, and the
      // two commands that make the package.
      exclude: [
        "**/*.d.ts",
        "src/main.tsx",
        "src/shell/**",
        "scripts/map.ts",
        "scripts/pinned-engine.ts",
        "scripts/engine-bundle.ts",
        "scripts/package.ts",
      ],
      thresholds: { lines: 80, branches: 80 },
    },
  },
});
