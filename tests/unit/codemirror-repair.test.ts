// The repair of CodeMirror is in what is built and in what is served, or neither is there at all.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, createServer, type Plugin } from "vite";
import { expect, test } from "vitest";
import { codeMirrorRepair, repaired } from "../../scripts/codemirror-repair.ts";
import app from "../../vite.config.ts";

const FILE = createRequire(import.meta.url)
  .resolve("@codemirror/view")
  .replace(/cjs$/, "js");
const code = readFileSync(FILE, "utf-8");
const REPAIR = "if (tile.breakAfter && !this.isAtDocEnd(cur)) this.lineBreak();";
/** The same, as a bundler writes it. */
const WRITTEN =
  /tile\.breakAfter && !this\.isAtDocEnd\(cur\)\) this\.lineBreak\(\);\s*\} else if \(isText/;

test("the pinned CodeMirror is repaired, in one place, and each line keeps its number", () => {
  const [before, now] = [code.split("\n"), repaired(code).split("\n")];
  expect(now).toHaveLength(before.length);
  expect(now.filter((line, at) => line !== before[at])).toEqual([
    `                    } ${REPAIR}`,
  ]);
});

test.each([
  ["is written in another way", code.replace("this.findPointInside(cur, fromTile.length);", "")],
  ["has it in two places", code + code],
  ["is repaired already", repaired(code)],
])("one that %s is not taken", (_, other) => {
  expect(() => repaired(other)).toThrow(
    /is not the one that scripts\/codemirror-repair\.ts repairs/,
  );
});

/** Builds this alone, and gives what comes of it. */
async function built(entry: string): Promise<string> {
  const alone: Plugin = {
    name: "entry",
    resolveId: (id) => (id === "entry" ? id : null),
    load: (id) => (id === "entry" ? entry : null),
  };
  const made = await build({
    ...{ configFile: false, logLevel: "silent", root: import.meta.dirname },
    build: { write: false, minify: false, rollupOptions: { input: "entry" } },
    plugins: [codeMirrorRepair(), alone],
  });
  const outputs = [made].flat().flatMap((one) => ("output" in one ? one.output : []));
  return outputs.map((one) => (one.type === "chunk" ? one.code : "")).join("");
}

test("it is in what is built", async () => {
  const from = JSON.stringify(FILE);
  expect(await built(`import { EditorView } from ${from}; window.kept = EditorView;`)).toMatch(
    WRITTEN,
  );
});

test("a build that does not meet CodeMirror's file fails", async () => {
  await expect(built("window.kept = 1;")).rejects.toThrow(/CodeMirror was not found/);
});

test("it is in what is served while the app is written", async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), "manuscript-guard-test-"));
  const server = await createServer({
    ...{ configFile: false, logLevel: "silent", cacheDir },
    root: join(import.meta.dirname, "../.."),
    server: { host: "127.0.0.1", port: 0, ws: false, watch: null },
    optimizeDeps: { include: ["@codemirror/view"], noDiscovery: true },
    plugins: [codeMirrorRepair()],
  });
  try {
    await server.listen();
    const ready = server.environments.client.depsOptimizer?.metadata.optimized["@codemirror/view"];
    await ready?.processing;
    expect(readFileSync(ready?.file ?? "", "utf-8")).toMatch(WRITTEN);
  } finally {
    await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
});

test("the app is built with it", () => {
  const names = [app.plugins].flat(3).map((one) => (one && "name" in one ? one.name : null));
  expect(names).toContain(codeMirrorRepair().name);
});
