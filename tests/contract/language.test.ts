// The live checks over the language server of the pinned engine, started as the shell starts it: it reads
// the text as it is typed, before it is saved, and beside a job of `serve` in the same folder.

import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  type PinnedEngine,
  PinnedLanguageServer,
  startPinnedEngine,
} from "../../scripts/pinned-engine.ts";
import { samePath } from "../../src/commands/paths.ts";
import { type Followed, LiveChecks, type Reading } from "../../src/engine/live.ts";
import { type Finding, readReport } from "../../src/findings/findings.ts";
import { Lines } from "../../src/findings/lines.ts";

const FILE = "manuscript/main.md";
/** By its whole name, as the engine gives it. */
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 #1 100%");
const path = join(paper, FILE);
/** Long enough for an engine that starts on a busy computer. */
const SLOW = { timeout: 60_000, interval: 50 };

let engine: PinnedEngine;
let shell: PinnedLanguageServer;
let live: LiveChecks;
let text: Followed;
let last: Reading | null = null;

const run = (command: string, values: object) =>
  engine.client.run({ command, values: { ...values }, folder: paper }, () => {}).ended;
/** What is found in the text, once that text is the one that was read. */
const read = (of: string) =>
  vi.waitFor(() => {
    if (last?.text !== of) throw new Error(`it was not read: ${JSON.stringify(live.state)}`);
    return last.findings;
  }, SLOW);

beforeAll(async () => {
  engine = startPinnedEngine();
  shell = new PinnedLanguageServer();
  live = new LiveChecks(shell);
  mkdirSync(paper);
  expect(await run("init", { title: "An invented paper" })).toMatchObject({ exit: 0 });
  live.begin(paper);
  const heard = (one: Reading | null) => {
    last = one;
  };
  text = live.follow({ project: paper, file: FILE, format: "markdown", heard });
});
afterAll(async () => {
  live.leave();
  await Promise.all([engine.stop(), shell.stop()]);
  rmSync(home, { recursive: true, force: true });
});

test("a number typed in text that is not saved is found, while a job runs in the folder", async () => {
  const saved = readFileSync(path, "utf8");
  const typed = `${saved}\nOf all the visits, 4711 were in Osaka.\n`;
  const those = (found: readonly Finding[]) => found.filter((one) => one.message.includes("4711"));
  text.now(saved, saved);
  expect(those(await read(saved))).toEqual([]);
  const job = run("check", { json: true });
  text.now(typed, saved);
  const [found] = those(await read(typed));
  const place = found?.place?.kind === "line" ? new Lines(typed).span(found.place) : null;
  expect(typed.slice(place?.from, place?.to)).toBe("4711");
  expect(readFileSync(path, "utf8")).toBe(saved);
  // Taken out again, it is no longer said, so what was said came of the text that was typed.
  text.now(saved, saved);
  expect(those(await read(saved))).toEqual([]);
  expect(await job).toMatchObject({ kind: "done" });
});

test("what is found in a text as it is typed is what the check finds in it, word for word", async () => {
  const typed = [
    "# Methods 😀 4711 people\n\nWe saw 😀 4712 visits, and 4712 more (n = 5).\n",
    "# 結果\n\n平均年齢は4713歳であった。Of {{results.none.x}} some.\n",
  ].join("\n");
  writeFileSync(path, typed);
  text.now(typed, typed);
  text.saved();
  const typedIn = await read(typed);
  const outcome = await run("check", { json: true });
  const report = outcome.kind === "done" ? readReport(outcome.json) : null;
  const checked = report?.findings.filter((one) => one.path !== null && samePath(one.path, path));
  expect(typedIn.length).toBeGreaterThanOrEqual(6);
  for (const one of typedIn) {
    const same = checked?.find((other) => other.key === one.key);
    // The words of a check may also be quoted.
    expect({ ...same, context: null, path }).toEqual({ ...one, path });
  }
  // The check finds more: what only the whole paper shows.
  expect(checked?.length).toBeGreaterThan(typedIn.length);
});

test("the text is held to the project as it is now, once the app says that a file of it changed", async () => {
  const typed = "Of 4711 patients.\n";
  text.now(typed, typed);
  expect(await read(typed)).toHaveLength(1);
  const settings = join(paper, "paper.yaml");
  const before = readFileSync(settings, "utf8");
  const agreed = 'conventions:\n  - { pattern: "4711", why: "an invented one" }\n';
  writeFileSync(settings, `${before.replace(/^conventions:.*$/m, "")}\n${agreed}`);
  last = null;
  live.changed();
  expect(await read(typed)).toEqual([]);
  writeFileSync(settings, before);
});

test("one that starts while text is not saved reads the text of its file first, and then what is typed", async () => {
  const server = new PinnedLanguageServer();
  const checks = new LiveChecks(server);
  const saved = "Of 4711 patients.\n";
  const typed = "Of {{results.none.x}} patients, 4712 late.\n";
  const heard: Reading[] = [];
  const hears = (one: Reading | null) => void (one && heard.push(one));
  try {
    const its = checks.follow({ project: paper, file: FILE, format: "markdown", heard: hears });
    its.now(typed, saved);
    checks.begin(paper);
    await vi.waitFor(() => expect(heard.at(-1)?.text).toBe(typed), SLOW);
    const first = heard.find((one) => one.text === saved);
    expect(first?.findings).toMatchObject([{ message: expect.stringContaining("4711") }]);
    expect(heard.at(-1)?.findings.some((one) => one.message.includes("4712"))).toBe(true);
  } finally {
    checks.leave();
    await server.stop();
  }
});

/** One that is told what the app's is not: to check the whole paper itself. */
class CheckingAll extends PinnedLanguageServer {
  override send(message: string): Promise<void> {
    return super.send(message.replace('"wholeCheck":false', '"wholeCheck":true'));
  }
}
/** What was said that only a check of the whole paper finds. */
const ofTheWhole = (one: PinnedLanguageServer) =>
  one.said.filter((said) => /"gate":"(?!G2")/.test(said)).length;

test("one save has one check: the server of the app makes none, and one that is told to does", async () => {
  const other = new CheckingAll();
  const checks = new LiveChecks(other);
  checks.begin(paper);
  const saved = "Of 4711 patients, and no abstract.\n";
  writeFileSync(path, saved);
  try {
    const its = checks.follow({ project: paper, file: FILE, format: "markdown", heard: () => {} });
    for (const one of [text, its]) {
      one.now(saved, saved);
      one.saved();
    }
    // By then the app's has had as long.
    await vi.waitFor(() => expect(ofTheWhole(other)).toBeGreaterThan(0), SLOW);
    expect(last?.text).toBe(saved);
    expect(ofTheWhole(shell)).toBe(0);
  } finally {
    checks.leave();
    await other.stop();
  }
});

test("the check of the whole paper is left to the app, also where it is asked for", async () => {
  // Asked for one all the same, it says that none was started, and why.
  const params = { command: "manuscript-guard.check", arguments: [] };
  await shell.send(
    JSON.stringify({ jsonrpc: "2.0", id: 99, method: "workspace/executeCommand", params }),
  );
  await vi.waitFor(() => expect(shell.said.join("\n")).toMatch(/left to the front end/), SLOW);
});

test("it ends when its input does, as when the app is gone", async () => {
  const other = new PinnedLanguageServer();
  const checks = new LiveChecks(other);
  checks.begin(paper);
  await vi.waitFor(() => expect(checks.state.kind).toBe("on"), SLOW);
  if (!other.process) throw new Error("it was not started");
  const ended = once(other.process, "exit");
  other.process.stdin.end();
  expect(await ended).toEqual([0, null]);
  await vi.waitFor(() =>
    expect(checks.state).toMatchObject({ kind: "stopped", reason: { status: 0 } }),
  );
});
