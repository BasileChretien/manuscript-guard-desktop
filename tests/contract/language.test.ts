// The language server of the pinned engine, started as the shell starts it: it reads the text as it is
// typed, before it is saved, and beside a job of `serve` in the same folder.

import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  type PinnedEngine,
  type PinnedLanguageServer,
  startPinnedEngine,
  startPinnedLanguageServer,
} from "../../scripts/pinned-engine.ts";

interface Found {
  code: string;
  message: string;
  range: { start: { line: number } };
}

/** By its whole name, as the engine gives it. */
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
const file = join(paper, "manuscript", "main.md");
const uri = pathToFileURL(file).href;
const TYPED = "Of all the visits, 4711 were in Osaka.";

let engine: PinnedEngine;
let language: PinnedLanguageServer;

beforeAll(async () => {
  engine = startPinnedEngine();
  language = startPinnedLanguageServer();
  mkdirSync(paper);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: paper },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
});
afterAll(async () => {
  await Promise.all([engine.stop(), language.stop()]);
  rmSync(home, { recursive: true, force: true });
});

test("a number typed in text that is not saved is found, while a job runs in the folder", async () => {
  const { connection } = language;
  const said: Found[][] = [];
  let told = () => {};
  connection.onNotification("textDocument/publishDiagnostics", (one) => {
    if (decodeURIComponent(one.uri) !== decodeURIComponent(uri)) return;
    said.push(one.diagnostics);
    told();
  });
  /** What it says of the text, once that is so of it. */
  const until = (is: (found: Found[]) => boolean) =>
    new Promise<Found[]>((done) => {
      told = () => {
        const last = said.at(-1);
        if (last && is(last)) done(last);
      };
      told();
    });
  const typed = (found: Found[]) => found.filter((one) => one.message.includes("4711"));

  await connection.sendRequest("initialize", { processId: null, rootUri: null, capabilities: {} });
  await connection.sendNotification("initialized", {});
  const text = readFileSync(file, "utf8");
  const document = { uri, languageId: "markdown", version: 1, text };
  await connection.sendNotification("textDocument/didOpen", { textDocument: document });
  const change = (version: number, now: string) =>
    connection.sendNotification("textDocument/didChange", {
      textDocument: { uri, version },
      contentChanges: [{ text: now }],
    });
  const job = engine.client.run(
    { command: "check", values: { json: true }, folder: paper },
    () => {},
  );

  await change(2, `${text}\n${TYPED}\n`);
  const [found] = typed(await until((all) => typed(all).length > 0));
  expect(found).toMatchObject({ code: "unclassified-number" });
  expect(found?.range.start.line).toBe(text.split("\n").length);
  expect(readFileSync(file, "utf8")).toBe(text);
  // Taken out again, it is no longer said, so what was said came of the text that was typed.
  await change(3, text);
  await until((all) => typed(all).length === 0);
  expect(await job.ended).toMatchObject({ kind: "done" });
});

test("it ends when its input does, as when the app is gone", async () => {
  const other = startPinnedLanguageServer();
  const ended = once(other.process, "exit");
  await other.connection.sendRequest("initialize", {
    processId: null,
    rootUri: null,
    capabilities: {},
  });
  other.process.stdin.end();
  expect(await ended).toEqual([0, null]);
});
