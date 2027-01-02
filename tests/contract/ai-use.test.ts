// The page "How AI was used" against the pinned engine: what the page reads is what the engine says, and
// what an author says yes to is what authors.yaml then has.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { UseOfAi } from "../../src/ai-use/ai-use.ts";
import { type Asked, askedOf, begun, type Draft } from "../../src/ai-use/declaring.ts";
import { type AiUse, hasRecords, type OnRecord, onRecord } from "../../src/ai-use/told.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { CLOSED } from "../../src/project/project.ts";
import { Turns } from "../../src/project/turns.ts";
import { ALL_SAID, CHAT, HELPER, READING } from "../support/ai-use.ts";

const ADA = "Ada Example";
const BLAISE = "Blaise Sample";
const AUTHORS = `# Who wrote it, in order.
schema: manuscript-guard/authors/1
authors:
  - {given: Ada, family: Example, email: ada@example.org}  # she answers the journal
  - {given: Blaise, family: Sample}
`;
/** As the authors have it once one of them has declared two uses. */
const DECLARED = `${AUTHORS}ai_use:
  declared_by: ${ADA}
  declared_on: 2026-12-01
  reviewed: true
  uses:
    - {tool: "${CHAT.tool}", provider: ${CHAT.provider}, purpose: ${CHAT.purpose}, what: "${CHAT.what}"}
    - {tool: ${HELPER.tool}, purpose: ${HELPER.purpose}, what: "${HELPER.what}"}
`;
/** The engine's record of a reading, by a model that was asked for it. */
const RECORD = `schema: manuscript-guard/review/1
round: 1
reviewer: methods
reviewed_by: lab/a-model
reviewed_on: 2026-12-20
verdict: pass
summary: What was counted is said.
findings: []
`;
const DIGEST = "a".repeat(64);
/** The engine's record of what a model found on the pages of the journal. */
const PAGE_READ = `schema: manuscript-guard/journal-reading/1
journal: an-invented-journal
article_type: Original research
reader: lab/a-page-reader
read_on: 2026-12-21
pages_sha256: ${DIGEST}
pages:
  - {path: profiles/journals/sources/an-invented-journal.txt, sha256: ${DIGEST}}
provenance: {provider: lab, model: a-page-reader, model_reported: null, host: example.org,
  prompt_sha256: ${DIGEST}, response_id: null, finish: stop, input_tokens: null, output_tokens: null,
  tool_version: 0.2.584}
proposals: []
refused: []
`;
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
const path = (file: string) => join(paper, file);
const authors = () => readFileSync(path("authors.yaml"), "utf8");
let engine: PinnedEngine;
let page: UseOfAi;

beforeAll(async () => {
  engine = startPinnedEngine();
  mkdirSync(paper);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: paper },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});
/** The person comes to the page of a paper whose authors.yaml is this. */
async function came(text: string): Promise<void> {
  writeFileSync(path("authors.yaml"), text);
  page = new UseOfAi(new Turns(engine.client), paper);
  await page.look();
}

function told(): AiUse {
  if (!page.state.told) throw new Error(JSON.stringify(page.state.failed));
  return page.state.told;
}

/** What a yes to this would declare. */
function asked(change: Partial<Draft>): Asked {
  const whole = askedOf({ ...begun(told()), by: ADA, ...change }, told());
  if (!whole) throw new Error("something is missing");
  return whole;
}

const typed = (...uses: (typeof CHAT | typeof HELPER)[]): Partial<Draft> => ({
  more: uses.length > 0,
  uses: uses.map((use, id) => ({ ...use, id, provider: use.provider ?? "" })),
});

/** The names in it, and in what is in it. */
function namesIn(value: unknown): unknown {
  if (Array.isArray(value)) return value.length > 0 ? [namesIn(value[0])] : [];
  if (value === null || typeof value !== "object") return null;
  return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, namesIn(one)]));
}

test("a paper nobody declared for says so, and a yes is written in the author's name", async () => {
  await came(AUTHORS);
  expect(told()).toMatchObject({
    declaration: null,
    unread: [],
    authors: [ADA, BLAISE],
    statement: { text: null, written: "{{statement.ai_use}}", placed_in: [] },
  });
  expect(told().statement.why).toMatch(/\w/);
  expect(told().kinds.length).toBeGreaterThan(0);
  for (const { kind, title, did, records } of told().kinds) {
    expect(
      [kind, title, did].every((one) => /\w/.test(one)),
      kind,
    ).toBe(true);
    expect(records).toEqual([]);
  }
  await page.declare(asked(typed(CHAT, HELPER)));
  expect(page.state).toMatchObject({ last: { kind: "declared" }, failed: null, draft: null });
  expect(told().declaration).toEqual({
    declared_by: ADA,
    declared_on: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
    reviewed: false,
    uses: [CHAT, HELPER],
  });
  expect(told().statement).toMatchObject({ why: null, text: expect.stringContaining(CHAT.tool) });
  // No other line is changed, and none of the authors' own comments is lost.
  expect(authors().replaceAll("\r\n", "\n").startsWith(AUTHORS)).toBe(true);
  // The tests of the page have an engine of their own: what that says, this one says by the same names.
  // The app does without what an older engine does not say.
  const { kinds, ...stand } = ALL_SAID;
  const said = namesIn({ damaged: [], ...told() });
  expect(said).toMatchObject(namesIn({ ...stand, kinds: kinds.slice(1) }) as object);
  // Once the file is as it was, the page says no longer that a declaration is written.
  expect(page.state.last).toEqual({ kind: "declared" });
  writeFileSync(path("authors.yaml"), AUTHORS);
  await page.look();
  expect(page.state).toMatchObject({ told: { declaration: null }, last: null });
});

test("what a use can be for is the same here as in the form of the command", async () => {
  await came(AUTHORS);
  const { commands } = (await engine.client.capabilities()) as Capabilities;
  const declare = commands.find(({ name }) => name === "declare");
  const taken = declare?.arguments.properties.purpose?.items?.enum;
  expect(taken?.length).toBeGreaterThan(0);
  expect(told().purposes.map(({ purpose }) => purpose)).toEqual(taken);
  // The page takes no other, as the form does not.
  const use = { ...CHAT, id: 0, purpose: "invented" };
  const draft = { ...begun(told()), by: ADA, more: true, uses: [use] };
  expect(askedOf(draft, told())).toBeNull();
  expect(
    askedOf({ ...draft, uses: [{ ...use, purpose: taken?.at(-1) ?? "" }] }, told()),
  ).not.toBeNull();
});

test("another author's yes takes the place of the first, and takes out what it was shown to", async () => {
  await came(DECLARED);
  expect(told().declaration).toMatchObject({ reviewed: true, uses: [CHAT, HELPER] });
  const next = asked({ ...typed(HELPER), by: BLAISE });
  expect(next.gone).toEqual({ uses: [CHAT], reviewed: true, unread: [], by: ADA });
  await page.declare(next);
  expect(page.state.last).toEqual({ kind: "declared" });
  expect(told().declaration).toMatchObject({
    declared_by: BLAISE,
    reviewed: false,
    uses: [HELPER],
  });
});

test("that nothing else was used is declared, and a yes to the page as it was writes nothing", async () => {
  await came(AUTHORS);
  const old = asked(typed(CHAT));
  await page.declare(asked({ more: false }));
  expect(page.state.last).toEqual({ kind: "declared" });
  // Which is not the same as nobody having said.
  expect(told().declaration).toMatchObject({ declared_by: ADA, uses: [] });
  expect(begun(told()).more).toBe(false);
  const before = authors();
  await page.declare(old);
  expect(page.state.last).toMatchObject({ kind: "refused", why: "changed" });
  expect(authors()).toBe(before);
  expect(told().declaration?.uses).toEqual([]);
});

test("words that are no declaration are said, and go only with a yes that showed them", async () => {
  const words = "We asked a chat now and then.";
  await came(`${AUTHORS}ai_use: ${words}\n`);
  expect(told().declaration).toBeNull();
  const shown = asked(typed(CHAT));
  expect(shown.gone.unread.join()).toContain(words);
  // The engine itself keeps them from one that does not say so.
  await page.declare({ ...shown, values: { ...shown.values, replace: false } });
  expect(page.state.last).toMatchObject({ kind: "refused", why: "engine" });
  expect(authors()).toContain(words);
  await page.declare(shown);
  expect(page.state.last).toEqual({ kind: "declared" });
  expect(told()).toMatchObject({ unread: [], declaration: { uses: [CHAT] } });
});

test("a model that read the journal's page alone is apart, and the statement does not name it", async () => {
  const folder = "profiles/journals/readings/an-invented-journal";
  mkdirSync(path(folder), { recursive: true });
  writeFileSync(path(`${folder}/one.yaml`), PAGE_READ);
  await came(AUTHORS);
  const { named, apart } = onRecord(told());
  expect(named).toEqual([]);
  expect(apart.flatMap(({ records }) => records)).toMatchObject([
    { record: `${folder}/one.yaml`, on: "2026-12-21" },
  ]);
  // So there is no work on the paper that the authors could say they reviewed.
  expect(hasRecords(told())).toBe(false);
  await page.declare(asked({ more: false }));
  expect(told().statement.text).toMatch(/\w/);
  expect(told().statement.text).not.toContain("a-page-reader");
  rmSync(path(folder), { recursive: true });
});

test("a model's record is on the page, and so is the file that has the statement", async () => {
  const [record, main] = ["review/round-1/methods.yaml", "manuscript/main.md"];
  mkdirSync(path("review/round-1"), { recursive: true });
  writeFileSync(path(record), RECORD);
  await came(AUTHORS);
  const records: OnRecord[] = told().kinds.flatMap((one) => one.records);
  expect(records).toMatchObject([{ record, on: "2026-12-20", number: 1 }]);
  expect(records[0]?.model).toContain("a-model");
  expect(namesIn(records[0])).toMatchObject(namesIn(READING) as object);
  // With a tool on record there is work the authors can answer for, though they declare no other.
  const text = readFileSync(path(main), "utf8");
  writeFileSync(path(main), `${text}\n${told().statement.written}\n`);
  await page.declare(asked({ more: false, reviewed: true }));
  expect(told().declaration).toMatchObject({ reviewed: true, uses: [] });
  expect(told().statement).toMatchObject({
    text: expect.stringContaining("a-model"),
    placed_in: [main],
  });
});

test("it is read again when a file changes, and that writes nothing", async () => {
  await came(AUTHORS);
  let state = CLOSED;
  const heard = new Set<() => void>();
  const leave = page.enter({
    get state() {
      return state;
    },
    subscribe: (on: () => void) => {
      heard.add(on);
      return () => heard.delete(on);
    },
  });
  await expect.poll(() => page.state.doing, { timeout: 60_000 }).toBeNull();
  writeFileSync(path("authors.yaml"), DECLARED.replace("Sample", "Third"));
  const before = authors();
  state = { ...state, changes: state.changes + 1 };
  for (const on of heard) on();
  await expect.poll(() => told().authors, { timeout: 60_000 }).toEqual([ADA, "Blaise Third"]);
  leave();
  expect(told().declaration?.uses).toEqual([CHAT, HELPER]);
  expect(authors()).toBe(before);
});
