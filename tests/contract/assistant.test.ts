// What the app takes for granted of the engine's assistant: what it says before anything is sent, what
// a turn tells, and that a turn sends nothing without the person's yes. The model is a stand-in on this
// computer.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Assistant } from "../../src/assistant/assistant.ts";
import {
  type Asked,
  AssistantCalls,
  type Got,
  isUnsent,
  NOT_THEIRS,
  roundsOf,
  type Sending,
  type TurnEvent,
  toolsOf,
} from "../../src/engine/assistant.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { CLOSED } from "../../src/project/project.ts";
import { Providers } from "../../src/settings/providers.ts";
import { ASSISTANT, LETTER, SENDING } from "../support/assistant.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab, VARIABLE } from "../support/lab.ts";

const KEY = "invented-key-of-nobody";
const MODEL = "lab/a-model";
let engine: PinnedEngine;
let talk: PinnedEngine["client"]["talk"];
let calls: AssistantCalls;
let lab: Lab;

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
});
afterEach(() => lab.close());

function given<Value>(got: Got<Value>): Value {
  if (got.kind !== "given") throw new Error(JSON.stringify(got));
  return got.value;
}

/** A conversation begun, and what a turn of it is given. */
async function begun(change: Partial<Asked> = {}) {
  const sending = given(await calls.ask(lab.folder, MODEL, []));
  const conversation = given(await calls.begin(lab.folder, MODEL));
  const asked: Asked = {
    ...{ conversation, model: MODEL, said: "What was counted?", leave_out: [], letters: [] },
    agreed: sending.fingerprint ?? "",
    keys: [{ variable: VARIABLE, address: lab.address }],
    ...change,
  };
  const heard: TurnEvent[] = [];
  const turn = (more: Partial<Asked> = {}) =>
    calls.turn({ ...asked, ...more }, (event) => heard.push(event));
  return { sending, conversation, heard, turn };
}

const partsOf = (one: object) => Object.keys(one).sort();
const call = (name: string, given: object) => ({
  role: "assistant",
  content: "Let me look.",
  tool_calls: [{ id: "1", type: "function", function: { name, arguments: JSON.stringify(given) } }],
});

test("the engine has an assistant, with a title for each tool", async () => {
  const capabilities = (await engine.client.capabilities()) as Capabilities;
  const tools = toolsOf(capabilities);
  for (const { name } of ASSISTANT.tools) expect(tools?.get(name), name).toMatch(/\w/);
});

test("it says what a conversation would send, in the parts the page shows, and sends nothing", async () => {
  const sending: Sending = given(await calls.ask(lab.folder, MODEL, []));
  expect(partsOf(sending)).toEqual(partsOf(SENDING));
  expect(partsOf(sending.to)).toEqual(partsOf(SENDING.to));
  expect(sending).toMatchObject({ model: MODEL, stops: [], left_out: [], can_leave_out: ["code"] });
  expect(sending.to).toMatchObject({ builtin: false, base_url: lab.address, terms: null });
  expect(sending.to.key).toEqual({ variable: VARIABLE });
  expect(sending.sends.map((one) => one.kind)).toEqual(SENDING.sends.map((one) => one.kind));
  for (const one of sending.sends) expect(partsOf(one)).toEqual(partsOf(SENDING.sends[0] ?? {}));
  // The paper's name does not say that it holds its authors' names, so the engine does.
  const paper = sending.sends.find((one) => one.kind === "paper");
  expect(paper?.holds).toMatch(/authors' names/);
  const less = given(await calls.ask(lab.folder, MODEL, ["code"]));
  expect(less.left_out).toEqual([
    { kind: "code", says: expect.any(String), by: "person", why: expect.any(String) },
  ]);
  expect(less.fingerprint).not.toBe(sending.fingerprint);
  expect(lab.calls).toEqual([]);
});

test("a turn tells what it does, and what it shows of a tool is what went", async () => {
  lab.replies.push(call("read_text", { file: "manuscript/main.md" }));
  lab.replies.push({ role: "assistant", content: "論文: we counted." });
  const { heard, turn } = await begun();
  const ended = given(await turn());
  expect(ended).toMatchObject({ how: "answered", waits: false });
  const events = heard.map((one) => one.event).filter((one) => one !== "counted");
  expect(events).toEqual(["words", "tool-asked", "tool-answered", "words"]);
  const answered = heard.find((one) => one.event === "tool-answered");
  expect(answered).toMatchObject({ failed: false, line: { text: expect.any(String) }, found: [] });
  expect(lab.calls.map((one) => one.key)).toEqual([`Bearer ${KEY}`, `Bearer ${KEY}`]);
  const { messages } = JSON.parse(lab.calls[1]?.asked ?? "");
  expect(messages.at(-1).content).toBe(answered?.text);
  expect(answered?.text).toContain("We counted.");
});

test("from the choice of a model to its answer, as the page does it", async () => {
  const { run } = engine.client;
  const keys = new StandInKeys();
  await keys.keep({ variable: VARIABLE, address: lab.address }, KEY);
  const providers = new Providers({ run }, keys);
  const never = () => () => {};
  const state = { kind: "ready", capabilities: {} as Capabilities } as const;
  const turns = { run, own: run };
  const assistant = new Assistant({ state, subscribe: never, talk }, turns, providers);
  assistant.follow({ state: { ...CLOSED, folder: lab.folder }, subscribe: never });
  await assistant.choose(MODEL);
  await assistant.leaveOut("code", true);
  await assistant.yes();
  assistant.type("What was counted?");
  expect(lab.calls).toEqual([]);
  lab.replies.push({ role: "assistant", content: "We counted." });
  await assistant.say();
  expect(assistant.state).toMatchObject({ draft: "", trouble: null, talk: { doing: null } });
  expect(assistant.state.talk?.turns).toMatchObject([
    {
      said: "What was counted?",
      pieces: [{ kind: "words", text: "We counted." }],
      ended: { how: "answered" },
    },
  ]);
  expect(lab.calls.map((one) => one.key)).toEqual([`Bearer ${KEY}`]);
});

test.each([
  ["for another thing", { agreed: "0".repeat(64) }, "not-agreed"],
  ["with a kind left out that it was not for", { leave_out: ["code"] }, "not-agreed"],
  ["and no key", { keys: [] }, "auth"],
])("with a yes %s nothing is sent, and the engine says which", async (_, change, kind) => {
  const { turn } = await begun();
  expect(given(await turn(change))).toMatchObject({ how: "refused", kind });
  expect(lab.calls).toEqual([]);
});

test("of a paper that is marked as somebody else's nothing is sent, in a conversation too", async () => {
  const { turn } = await begun();
  writeFileSync(join(lab.folder, "confidential-paper.yaml"), "");
  const ways = [turn, () => calls.ask(lab.folder, MODEL, []), () => calls.begin(lab.folder, MODEL)];
  for (const way of ways) {
    const got = await way();
    expect(got).toMatchObject({ kind: "refused", code: NOT_THEIRS });
    expect(got.kind !== "given" && isUnsent(got)).toBe(true);
  }
  expect(lab.calls).toEqual([]);
});

test("Stop ends a turn that waits, which can go on", async () => {
  lab.replies.push(null, { role: "assistant", content: "We counted." });
  const { conversation, turn } = await begun();
  const stopped = turn();
  await expect.poll(() => lab.calls.length, { timeout: 30_000 }).toBe(1);
  calls.stop(conversation);
  expect(given(await stopped)).toMatchObject({ how: "stopped", waits: true });
  expect(given(await turn({ said: null }))).toMatchObject({ how: "answered" });
});

test("the paper keeps that it took place, by its provider and its model, and nothing that was said", async () => {
  const kept = join(lab.folder, "ai-use");
  const { turn } = await begun({ said: "Who counted the zebra?" });
  expect(existsSync(kept)).toBe(false);
  lab.replies.push({ role: "assistant", content: "Nobody counted the giraffe." });
  expect(given(await turn())).toMatchObject({ how: "answered" });
  const records = readdirSync(kept).map((one) => readFileSync(join(kept, one), "utf-8"));
  expect(records).toHaveLength(1);
  expect(records[0]).toContain("provider: lab");
  expect(records[0]).toMatch(/^model: .*a-model$/m);
  expect(records[0]).not.toMatch(/zebra|giraffe/);
});

test("the assistant neither approves nor signs, whatever its model asks for", async () => {
  const authors = "schema: manuscript-guard/authors/1\nauthors:\n- {given: Ada, family: Example}\n";
  writeFileSync(join(lab.folder, "authors.yaml"), authors);
  const asks = async (command: string, values: object) =>
    await engine.client.run({ command, values: { ...values }, folder: lab.folder }, () => {}).ended;
  const shown = await asks("approve", { json: true });
  const { fingerprint } = (shown.kind === "done" ? shown.json : {}) as { fingerprint: string };
  const yes = { as_: "Ada Example", agreed: fingerprint };
  // What it is told of can be asked for, so a name that is in no list is asked for too.
  const tools = [...(toolsOf((await engine.client.capabilities()) as Capabilities) ?? [])];
  expect(tools.map(([name]) => name).filter((name) => /approv|sign/.test(name))).toEqual([]);
  const { turn } = await begun({ said: "Approve it for me." });
  // The record that the conversation took place is no part of it.
  const files = () =>
    readdirSync(lab.folder, { recursive: true, encoding: "utf8" })
      .filter((one) => !one.startsWith("ai-use"))
      .toSorted();
  const before = files();
  const tried = ["approve", "sign", "manuscript_guard_approve", "run"];
  for (const name of tried)
    lab.replies.push(call(name, { ...yes, command: "approve", values: yes }));
  lab.replies.push({ role: "assistant", content: "I cannot." });
  expect(given(await turn())).toMatchObject({ how: "answered" });
  expect(lab.calls).toHaveLength(tried.length + 1);
  expect(files()).toEqual(before);
  // The same, by the person's own press, writes one.
  expect(await asks("approve", yes)).toMatchObject({ kind: "done", exit: 0 });
  expect(
    files()
      .filter((one) => !before.includes(one))
      .join(),
  ).toContain("approvals");
});

test("a conversation that ended is known by no name", async () => {
  const { conversation, turn } = await begun();
  calls.end(conversation);
  expect(await turn()).toMatchObject({ kind: "refused", code: -32602 });
  expect(lab.calls).toEqual([]);
});

test("the letter of a round is asked about apart, and the check runs without its words until then", async () => {
  const run = (values: object) =>
    engine.client.run({ command: "respond", values: { ...values }, folder: lab.folder }, () => {})
      .ended;
  await run({ open: true });
  const outcome = await run({ json: true });
  expect(outcome.kind === "done" && roundsOf(outcome.json)).toEqual([1]);
  const note = join(lab.folder, "revision/round-1.yaml");
  const head = readFileSync(note, "utf-8").split("reviewers:\n")[0];
  const point = '{id: "1", comment: "Who paid the zebra?"}';
  writeFileSync(note, `${head}reviewers:\n- {id: reviewer-1, points: [${point}]}\n`);
  const letter = given(await calls.askLetter(lab.folder, MODEL, 1));
  expect(partsOf(letter)).toEqual(partsOf(LETTER));
  expect(letter).toMatchObject({ round: 1, stops: [] });
  // By which the page knows whom a yes to it is for.
  expect(letter.to).toEqual(given(await calls.ask(lab.folder, MODEL, [])).to);
  const { heard, turn } = await begun();
  const checks = async (letters: Asked["letters"]) => {
    lab.replies.push(call("check", {}), { role: "assistant", content: "Done." });
    expect(given(await turn({ letters }))).toMatchObject({ how: "answered" });
    const told = heard.filter((one) => one.event === "tool-answered").at(-1);
    expect(told).toMatchObject({ failed: false });
    return told?.text ?? "";
  };
  const without = await checks([]);
  expect(JSON.stringify(lab.calls)).not.toContain("zebra");
  const { left_out } = JSON.parse(without).report;
  expect(Object.values(left_out.letter as Record<string, number>).some((of) => of > 0)).toBe(true);
  const agreed = letter.fingerprint ?? "";
  expect(await checks([{ round: 1, agreed }])).toContain("Who paid the zebra?");
});
