// A change the assistant proposes, from the model to the file and the record, as the page has it done:
// what the engine says of it, what it writes on the person's yes, and what it leaves for them after it
// was stopped. The model is a stand-in on this computer.

import { once } from "node:events";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { type Offer, Proposals } from "../../src/assistant/proposals.ts";
import { type Asked, AssistantCalls, type Got } from "../../src/engine/assistant.ts";
import { type Proposal, Proposing } from "../../src/engine/proposed.ts";
import { Texts } from "../../src/engine/texts.ts";
import type { Paper } from "../../src/write/paper.ts";
import { Writing } from "../../src/write/writing.ts";
import { Lab, VARIABLE } from "../support/lab.ts";
import { editors, noChecks, StandInFolder } from "../support/writing.ts";

const KEY = "invented-key-of-nobody";
const MODEL = "lab/a-model";
const MAIN = "manuscript/main.md";
const LINE = "We counted the visits twice.";
const BETTER = "All visits were counted twice.";

let engine: PinnedEngine;
let talk: PinnedEngine["client"]["talk"];
let calls: AssistantCalls;
let lab: Lab;
let paper: Paper;
let proposals: Proposals;

beforeAll(() => {
  engine = startPinnedEngine();
  // The key is added to a turn here, as the shell adds it.
  talk = (request, params, on) => {
    const { keys } = params as { keys?: object[] };
    const given = keys?.map((one) => ({ ...one, key: KEY }));
    return engine.client.talk(request, { ...params, ...(given && { keys: given }) }, on);
  };
  calls = new AssistantCalls({ talk });
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
  lab.write(LINE);
  const { unsaved, aside } = new StandInFolder();
  const writing = new Writing(engine.client, unsaved, aside, noChecks(), editors().edit);
  paper = writing.of(lab.folder);
  proposals = new Proposals(new Proposing({ talk }));
});
afterEach(() => lab.close());

function given<Value>(got: Got<Value>): Value {
  if (got.kind !== "given") throw new Error(JSON.stringify(got));
  return got.value;
}

const onDisk = () => readFileSync(join(lab.folder, MAIN), "utf8");
/** All that the paper's record of the assistant holds. */
function record(): string {
  const folder = join(lab.folder, "ai-use");
  const files = existsSync(folder) ? readdirSync(folder) : [];
  return files.map((one) => readFileSync(join(folder, one), "utf8")).join("\n");
}

/** The model proposes these words in the place of the line, and the change is what the engine tells. */
async function proposed(words = BETTER, more: object = {}) {
  const asked = { file: MAIN, passage: LINE, words, why: "It is shorter.", purpose: "editing" };
  const change = JSON.stringify({ ...asked, ...more });
  lab.replies.push(
    {
      ...{ role: "assistant", content: "Let me." },
      tool_calls: [
        { id: "1", type: "function", function: { name: "propose_edit", arguments: change } },
      ],
    },
    { role: "assistant", content: "Look at it." },
  );
  const sending = given(await calls.ask(lab.folder, MODEL, []));
  const conversation = given(await calls.begin(lab.folder, MODEL));
  const turn: Asked = {
    ...{ conversation, model: MODEL, said: "Say it better.", leave_out: [], letters: [] },
    agreed: sending.fingerprint ?? "",
    keys: [{ variable: VARIABLE, address: lab.address }],
  };
  const found: (Proposal | "unreadable" | null)[] = [];
  const ended = await calls.turn(turn, (event) => {
    if (event.event === "tool-answered") found.push(event.proposal);
  });
  expect(given(ended)).toMatchObject({ how: "answered" });
  return { conversation, change: found[0] ?? null };
}

/** The same, waiting for the person. */
async function waiting(...asked: Parameters<typeof proposed>) {
  const { conversation, change } = await proposed(...asked);
  if (change === null || change === "unreadable") throw new Error(`no change: ${change}`);
  proposals.comes(conversation, change);
  proposals.shown();
  return { conversation, change };
}
const offer = (): Offer => {
  const [one] = proposals.state.offers;
  if (!one) throw new Error("nothing is proposed");
  return one;
};

test("a change is read whole, and nothing is written of it", async () => {
  const { change } = await waiting();
  expect(change).toMatchObject({
    ...{ file: MAIN, section: "Methods", passage: LINE, words: BETTER },
    ...{ why: "It is shorter.", purpose: "editing", report: { ok: true } },
  });
  expect(change.parts.some((one) => one.was !== one.now)).toBe(true);
  expect(onDisk()).toContain(LINE);
  expect(record()).not.toContain(BETTER);
});

test("accepted, it is in the file and in the text on the screen, and the record holds it", async () => {
  const { change } = await waiting();
  await proposals.take(change.id, paper);
  expect(offer()).toMatchObject({ answer: "as proposed", trouble: null });
  expect(onDisk()).toBe(`# Methods\n\n${BETTER}\n`);
  expect(paper.state.open.map((one) => one.text)).toEqual([onDisk()]);
  expect(paper.unsaved).toEqual([]);
  expect(record()).toContain(BETTER);
  expect(record()).toContain("as proposed");
  // It is one yes: the engine takes no second.
  const now = await new Texts(engine.client).read(lab.folder, MAIN);
  if (now.kind !== "given") throw new Error(now.kind);
  const again = await new Proposing({ talk }).accept(change.id, now.value, null, null);
  expect(again).toMatchObject({ kind: "not-taken", why: "gone" });
});

test("a part of it is taken as a part, and the person's words as theirs", async () => {
  const { change } = await waiting("All visits were counted three times.");
  const places = change.parts.flatMap((one, at) => (one.was === one.now ? [] : [at]));
  expect(places.length).toBeGreaterThan(1);
  proposals.tick(change.id, places.at(-1) ?? 0, false);
  await proposals.take(change.id, paper);
  expect(offer()).toMatchObject({ answer: "in part", trouble: null });
  expect(record()).toContain("in part");
  expect(onDisk()).not.toContain("three times");
});

test("the person's own words are written, for what they say it is", async () => {
  const { change } = await waiting();
  proposals.word(change.id, "Each visit was counted twice.");
  proposals.isFor(change.id, "drafting");
  await proposals.take(change.id, paper);
  expect(offer()).toMatchObject({ answer: "changed", trouble: null });
  expect(onDisk()).toContain("Each visit was counted twice.");
  expect(record()).toMatch(/purpose: drafting/);
});

test("left out, it is in no file, and the engine holds it no more", async () => {
  const { change } = await waiting();
  await proposals.leave(change.id);
  expect(offer().answer).toBe("left-out");
  expect(onDisk()).toContain(LINE);
  expect(await new Proposing({ talk }).refuse(change.id)).toMatchObject({
    ...{ kind: "refused", code: -32005, data: { why: "gone" } },
  });
});

test("words that lose a citation are not taken, and what was found is said", async () => {
  lab.write("We counted the visits [@who2020].");
  const { change } = await waiting("All visits were counted [@who2020].", {
    passage: "We counted the visits [@who2020].",
  });
  proposals.word(change.id, "All visits were counted.");
  await proposals.take(change.id, paper);
  const { answer, trouble } = offer();
  expect(answer).toBeNull();
  expect(trouble).toMatchObject({
    kind: "not-taken",
    why: "facts",
    said: expect.stringMatching(/\w/),
  });
  const found = trouble?.kind === "not-taken" ? trouble.report?.findings : [];
  expect(found?.map((one) => one.severity)).toContain("fail");
  expect(onDisk()).toContain("[@who2020]");
  proposals.word(change.id, null);
  await proposals.take(change.id, paper);
  expect(offer().answer).toBe("as proposed");
});

test("a file that was changed outside the app is not written over", async () => {
  const { change } = await waiting();
  await paper.look();
  await paper.open(MAIN);
  const theirs = `# Methods\n\n${LINE}\n\nIn Word.\n`;
  writeFileSync(join(lab.folder, MAIN), theirs);
  await proposals.take(change.id, paper);
  // The text is read again, and holds the place of the change still.
  expect(onDisk()).toContain("In Word.");
  const { answer, trouble } = offer();
  expect([answer, trouble?.kind]).toEqual([null, "changed"]);
  await proposals.take(change.id, paper);
  expect(offer().answer).toBe("as proposed");
  expect(onDisk()).toBe(`# Methods\n\n${BETTER}\n\nIn Word.\n`);
});

test("with its conversation the engine lets go of it", async () => {
  const { conversation, change } = await waiting();
  calls.end(conversation);
  await proposals.take(change.id, paper);
  expect(offer().answer).toBe("gone");
  expect(onDisk()).toContain(LINE);
});

/** Leaves the mark of an engine that stopped as it wrote the change, which it had recorded. */
const LEFT = `
import sys
from pathlib import Path
from manuscript_guard import ai_use_record as kept, hold
from manuscript_guard.serve import texts
root, name, line, words = Path(sys.argv[1]), *sys.argv[2:]
was = texts.read(texts.Asked(root, name))
mark = kept.Unfinished(was["digest"], "0" * 64, hold.computer(), line, words)
one = kept.begin(root, provider="lab", model="some-model")
kept.accepted(one, kept.Change("editing", name, "Methods", words, kept.WHOLE, "some-model", mark))
`;
async function stopped() {
  const python = startPython(["-c", LEFT, lab.folder, MAIN, LINE, BETTER]);
  const log = await text(python.stderr);
  if (python.exitCode === null) await once(python, "close");
  expect(python.exitCode, log).toBe(0);
}
/** What the engine says it had left in this paper. */
async function lookedAt() {
  proposals.open(lab.folder);
  await proposals.look();
  expect(proposals.state).toMatchObject({ unread: [], failed: null });
}

test("a change that an engine recorded and did not write is proposed again", async () => {
  await stopped();
  await lookedAt();
  expect(proposals.state.asks).toEqual([]);
  expect(offer()).toMatchObject({ talk: null, isShown: true, proposal: { words: BETTER } });
  await proposals.take(offer().proposal.id, paper);
  expect(offer().answer).toBe("as proposed");
  expect(onDisk()).toContain(BETTER);
});

test("where the file was changed since, the person says whether it is in the text", async () => {
  await stopped();
  writeFileSync(join(lab.folder, MAIN), `# Methods\n\n${LINE}\n\nIn Word.\n`);
  await lookedAt();
  expect(proposals.waiting).toEqual([]);
  const [ask] = proposals.state.asks;
  expect(ask).toMatchObject({ file: MAIN, section: "Methods", passage: LINE, words: BETTER });
  expect(ask?.on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await proposals.settle(ask?.change ?? "", false);
  expect(proposals.state.asks).toEqual([]);
  expect(record()).not.toContain(BETTER);
  await proposals.look();
  expect(proposals.state.asks).toEqual([]);
});
