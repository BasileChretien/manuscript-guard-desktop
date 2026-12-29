// The response letter and the copy of the paper with its changes marked, against the pinned engine: what
// the page gives by name is there, and it reads what the engine says of the letter.

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Builds, KNOWN, type Marked, SINCE, toldOf } from "../../src/build/build.ts";
import { Desk } from "../../src/commands/desk.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { letterOf, wentHow } from "../../src/respond/letter.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { valuesOf } from "../../src/respond/sent.ts";
import { letter } from "../support/letter.ts";
import { noLetters } from "../support/letters.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 3-")));
const NOTE = join(root, "revision/round-1.yaml");
const MAIN = join(root, "manuscript/main.md");
const LETTER = join(root, "build", "response-to-reviewers.docx");
/** The paper as it was sent, which the round keeps where it is opened after a build. */
const SENT = join(root, "revision/round-1/submitted/manuscript.docx");
const TEXT = "# Methods\n\nA case was an adult.\n\n# Results\n\nWe counted.\n";
/** Before the first test a paper is built, which takes a minute by itself on a busy computer. */
const LONG = 300_000;
const TRACKED: Marked = { since: null, inColour: false };
let engine: PinnedEngine;
let respond: Command;
let build: Command;
let rounds: Rounds;
let builds: Builds;
let schema: { properties: { letter?: { required: string[] } } };

const run = async (command: string, values: object) => {
  const { ended } = engine.client.run({ command, values: { ...values }, folder: root }, () => {});
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
};

beforeAll(async () => {
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities & {
    output_schemas: Record<string, unknown>;
  };
  schema = document.output_schemas["respond.schema.json"] as typeof schema;
  respond = document.commands.find((one) => one.name === COMMAND) as Command;
  build = document.commands.find((one) => one.name === "build") as Command;
  const turns = new Turns(engine.client);
  rounds = new Rounds(turns, noLetters());
  const documents = { open: async () => {}, show: async () => {} };
  builds = new Builds(new Desk(turns), documents, { built: () => {} });
  await run("init", { title: "An invented paper" });
  writeFileSync(MAIN, TEXT);
  if (HAS_PANDOC) await run("build", { offline: true });
  await run(COMMAND, { open: true });
  writeFileSync(MAIN, TEXT.replace("We counted.", "We counted each case twice."));
}, LONG);
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** The round, with a first point that is answered, and a second as it is given. */
function answer(second: string) {
  const head = readFileSync(NOTE, "utf-8").split("reviewers:\n")[0];
  const claim = '{kind: text, quote: "We counted each case twice.", section: Results}';
  writeFileSync(
    NOTE,
    `${head}reviewers:
- id: reviewer-1
  points:
  - {id: "1", comment: "Say how. 数え方は?", response: "We now say it.", changed: [${claim}]}
  - {id: "2", comment: "And the ages?"${second}}
`,
  );
}

/** The letter, asked for as the page asks. */
async function write(draft: boolean) {
  await rounds.sent.start(respond, root, { kind: "letter", draft, copy: null });
  const { run } = rounds.sent.desk.of(respond);
  if (!run) throw new Error("nothing was run");
  return { went: wentHow(run), letter: letterOf(run) };
}

/** The paper with its copy, asked for as the page asks. */
async function marked(copy: Marked) {
  await builds.start(build, root, { live: false, unchecked: false, marked: copy });
  const { run } = builds.desk.of(build);
  return run && toldOf(run);
}

const isWord = (path: string) => readFileSync(path).subarray(0, 2).toString() === "PK";

test("what the page gives by name is there", () => {
  const kinds = (command: Command) =>
    Object.fromEntries(fieldsOf(command).map(({ name, kind }) => [name, kind]));
  const asked = Object.keys(valuesOf({ kind: "letter", draft: false, copy: null }));
  for (const one of asked) expect(kinds(respond), one).toHaveProperty(one, "switch");
  expect(kinds(build)).toMatchObject({
    ...{ [KNOWN.marked]: "switch", [KNOWN.inColour]: "switch", [SINCE]: "path" },
  });
});

test("the page's tests give of a letter what the engine gives", () => {
  expect(Object.keys(letter()).sort()).toEqual(schema.properties.letter?.required.toSorted());
});

test.skipIf(HAS_PANDOC)("with no pandoc there is no letter, and the page is told why", async () => {
  answer("");
  const { went, letter } = await write(true);
  expect(went).toBe("not");
  expect(letter).toMatchObject({ isWritten: false, why: expect.stringMatching(/pandoc/) });
});

test.skipIf(!HAS_PANDOC)(
  "a letter with a point not ready is a draft, and none to send is written",
  async () => {
    answer("");
    const draft = await write(true);
    expect(draft.went).toBe("draft");
    expect(draft.letter).toMatchObject({ path: LETTER, isWritten: true, why: null, findings: [] });
    expect(draft.letter?.draft).toMatch(/1 of 2 points is not answered/);
    expect(isWord(LETTER)).toBe(true);
    // Nor is the draft left there, to be sent for one.
    const whole = await write(false);
    expect(whole.went).toBe("not");
    expect(whole.letter?.why).toMatch(/1 of 2 points is not answered/);
    expect(existsSync(LETTER)).toBe(false);
  },
);

test.skipIf(!HAS_PANDOC)(
  "once all is answered the letter is there to be sent, and names the works it lacks",
  async () => {
    answer(', response: "We did not, as others [@doe2020].", rebutted: "We have no data."');
    const { went, letter } = await write(false);
    expect(went).toBe("made");
    expect(letter).toMatchObject({
      ...{ path: LETTER, isWritten: true, why: null, draft: null, unknown: ["doe2020"] },
      kept: [],
    });
    expect(isWord(LETTER)).toBe(true);
  },
);

test.skipIf(!HAS_PANDOC)(
  "the copy shows its changes tracked, or in colour, against what the round keeps or the person names",
  async () => {
    const kept = await marked(TRACKED);
    expect(kept?.built.map(({ kind }) => kind)).toEqual(["manuscript", "marked-up"]);
    const [paper, copy] = kept?.built ?? [];
    // The two have one name, which is why the page says their folders.
    expect(copy?.path).toBe(join(root, "build", "marked-up", "manuscript.docx"));
    expect(isWord(copy?.path as string)).toBe(true);
    expect(paper?.path).toBe(join(root, "build", "manuscript.docx"));

    const elsewhere = join(root, "as sent 前.docx");
    renameSync(SENT, elsewhere);
    const without = await marked(TRACKED);
    expect(without?.built.map(({ kind }) => kind)).toEqual(["manuscript"]);
    expect(without?.against).toEqual([expect.stringMatching(/^no marked-up copy/)]);
    const given = await marked({ since: elsewhere, inColour: true });
    expect(given?.sendable).toBe(true);
    expect(given?.built[1]).toMatchObject({
      kind: "marked-up",
      path: join(root, "build", "marked-up", "manuscript.highlighted.docx"),
    });
  },
);
