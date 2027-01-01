// The covering letter against the pinned engine: what the page is told of it, its beginning on the page's
// own call, and that it is written as a file of the paper's text. The journal and the paper are invented.

import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  type PinnedEngine,
  PinnedLanguageServer,
  startPinnedEngine,
} from "../../scripts/pinned-engine.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { LiveChecks, type Reading } from "../../src/engine/live.ts";
import { Texts } from "../../src/engine/texts.ts";
import { Turns } from "../../src/project/turns.ts";
import { CoveringOf, canBegin, standingOf } from "../../src/send/covering.ts";
import { told } from "../support/covering.ts";
import { ASKED, filled, goesToTheJournal, LETTER } from "../support/letter-journal.ts";
import { readyPaper } from "../support/ready-paper.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 3-")));
const path = join(root, LETTER);
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let letter: CoveringOf;

let begunText = "";
/** It with this sentence in the gap for what the paper reports. */
const withSentence = (sentence: string) => filled(begunText, sentence);

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  letter = new CoveringOf(new Turns(engine.client), root);
  await readyPaper(root);
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

const stands = () => standingOf(letter.state);
const codes = () => letter.state.told?.stops.map(({ code }) => code);

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  $defs: Record<string, { required?: string[] }>;
  properties: Record<string, { required?: string[]; items?: { required?: string[] } }>;
}

test("the engine has the command with what the page gives it, and the key that names the journal", () => {
  expect(canBegin(document)).toBe(true);
  const set = document.commands.find(({ name }) => name === "set");
  const key = set && fieldsOf(set).find(({ name }) => name === "key");
  expect(JSON.stringify(key)).toContain("target_journal");
});

test("the tests of the page say what the engine's schema does", () => {
  const { required } = document.output_schemas["covering-letter.schema.json"] as Schema;
  expect(Object.keys(told()).toSorted()).toEqual(required.toSorted());
});

test("with no journal the engine says that none can be begun, and begins none", async () => {
  await letter.look();
  expect(stands()).toEqual({ kind: "nowhere" });
  expect(letter.state.told?.none).toMatch(/target_journal/);
  await letter.begin();
  expect(letter.state.last).toMatchObject({ kind: "not", said: expect.stringMatching(/journal/) });
});

test("a letter is begun once, with what is on record and a gap where only the authors can speak", async () => {
  goesToTheJournal(root);
  await letter.look();
  expect(stands()).toEqual({ kind: "none" });
  expect(letter.state.told).toMatchObject({
    letter: { file: LETTER, isThere: false, journal: "An invented journal", round: null },
    asks: [ASKED],
  });
  await letter.begin();
  expect(letter.state.last).toEqual({ kind: "begun" });
  expect(codes()).toEqual(["letter-gap", "letter-gap"]);
  begunText = readFileSync(path, "utf8");
  expect(begunText).toContain("Ada Example");
  // Once more, and the one that is there is left as it is.
  await letter.begin();
  expect(letter.state.last).toMatchObject({ kind: "not", said: expect.stringMatching(/already/) });
  expect(stands()).toEqual({ kind: "left", count: 2 });
  expect(readFileSync(path, "utf8")).toBe(begunText);
});

test("one is written before the results are read, so an end with no answer is not taken for none", async () => {
  const results = join(root, "results", "01_main.json");
  const before = readFileSync(results);
  rmSync(path);
  writeFileSync(results, "{ not json");
  await letter.begin();
  expect(readFileSync(path, "utf8")).toBe(begunText);
  expect(letter.state.last).toMatchObject({
    ...{ kind: "not-known", said: expect.stringMatching(/cannot parse/) },
  });
  writeFileSync(results, before);
  await letter.look();
  expect(letter.state.last).toBeNull();
  expect(stands()).toEqual({ kind: "left", count: 2 });
});

test("it is the last file of the text, and a number in it passes only as one put in from the list", async () => {
  const texts = new Texts(engine.client);
  const files = await texts.files(root);
  expect(files).toMatchObject({ kind: "given" });
  const last = files.kind === "given" ? files.value.files.at(-1) : null;
  expect(last).toMatchObject({ file: LETTER, part: "letter", format: "markdown" });
  /** Writes it as the page does, and has the engine say where it stands. */
  const writes = async (sentence: string) => {
    const now = await texts.read(root, LETTER);
    if (now.kind !== "given") throw new Error(JSON.stringify(now));
    const saved = await texts.save(root, LETTER, {
      text: withSentence(sentence),
      digest: now.value.digest,
    });
    expect(saved).toMatchObject({ kind: "saved" });
    await letter.look();
  };
  await writes("We saw 4711 people.");
  expect(stands()).toEqual({ kind: "left", count: 1 });
  expect(codes()).toEqual(["letter-unbound-number"]);
  await writes("The mean age was {{results.age.mean}} years.");
  expect(letter.state.told?.stops).toEqual([]);
  expect(stands()).toEqual({ kind: "done" });
});

test("the live checks do not read it, as the page says", async () => {
  const shell = new PinnedLanguageServer();
  const live = new LiveChecks(shell);
  let last: Reading | null = null;
  const heard = (one: Reading | null) => {
    last = one;
  };
  try {
    live.begin(root);
    const typed = withSentence("We saw 4711 people.");
    const text = live.follow({ project: root, file: LETTER, format: "markdown", heard });
    text.now(typed, typed);
    await vi.waitFor(() => expect(last?.text).toBe(typed), { timeout: 60_000, interval: 50 });
    expect(last).toMatchObject({ findings: [] });
  } finally {
    live.leave();
    await shell.stop();
  }
});

test("of a letter that the engine lists no more, it says whether that is gone or of an earlier submission", async () => {
  const texts = new Texts(engine.client);
  const now = await texts.read(root, LETTER);
  if (now.kind !== "given") throw new Error(JSON.stringify(now));
  const became = () => texts.unlisted(root, LETTER, now.value.digest);
  const isListed = async () => {
    const got = await texts.files(root);
    if (got.kind !== "given") throw new Error(JSON.stringify(got));
    return got.value.files.some(({ file }) => file === LETTER);
  };
  const before = readFileSync(path, "utf8");
  expect([await isListed(), await became()]).toEqual([true, null]);
  const paper = join(root, "paper.yaml");
  const named = readFileSync(paper, "utf8");
  const other = named.replace("target_journal: demo-journal", "target_journal: another-journal");
  for (const yaml of [other, named.replace(/^target_journal:.*\n/m, "")]) {
    expect(yaml).not.toBe(named);
    writeFileSync(paper, yaml);
    expect([await isListed(), await became()]).toEqual([false, "no-part"]);
  }
  expect(readFileSync(path, "utf8")).toBe(before);
  writeFileSync(paper, named);
  rmSync(path);
  expect([await isListed(), await became()]).toEqual([false, "gone"]);
});
