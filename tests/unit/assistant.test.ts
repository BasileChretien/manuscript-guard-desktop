import { expect, test } from "vitest";
import { Assistant } from "../../src/assistant/assistant.ts";
import { begun, heard, resumed, type Turn } from "../../src/assistant/turns.ts";
import type { Job, Outcome } from "../../src/engine/client.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Store } from "../../src/settings/store.ts";
import {
  answers,
  asks,
  ended,
  FINGERPRINT,
  HERE,
  LAB,
  LETTER,
  MISTRAL,
  SENDING,
  StandInEngine,
  settled,
  without,
  words,
} from "../support/assistant.ts";
import { StandInKeys } from "../support/keys.ts";

const FOLDER = "C:/papers/論文";
const KEY = { variable: "MISTRAL_API_KEY", address: "https://api.mistral.ai/v1" };

class StandInProject extends Store<ProjectState> {
  open(folder: string | null): void {
    this.become({ ...CLOSED, folder });
  }
}

interface Given {
  /** Null where the engine cannot say them. A test can change them meanwhile. */
  rounds?: number[] | null;
  keys?: (typeof KEY)[];
}

/** The assistant of a paper that is open, with a key for Mistral and rounds of review where it has them. */
function made(given: Given = {}) {
  const { keys = [KEY] } = given;
  const engine = new StandInEngine();
  const jobs: Job[] = [];
  const run = (job: Job) => {
    jobs.push(job);
    const schema = "manuscript-guard/respond/1";
    const { rounds = [] } = given;
    const json = rounds && { schema, rounds: rounds.map((round) => ({ round })) };
    const outcome: Outcome = { kind: "done", exit: 0, line: [], json };
    return { ended: Promise.resolve(outcome), stop: () => {} };
  };
  const shell = new StandInKeys();
  for (const { variable, address } of keys) shell.kept.set(`${variable} ${address}`, "invented");
  const providers = new Providers({ run }, shell);
  const assistant = new Assistant(engine, { run, own: run }, providers);
  const project = new StandInProject(CLOSED);
  assistant.follow(project);
  project.open(FOLDER);
  return { assistant, engine, project, jobs, state: () => assistant.state };
}

/** The same, once the person was asked. */
async function asked(sending: object = {}, given: Given = {}) {
  const all = made(given);
  void all.assistant.choose("mistral/large");
  await all.engine.gives("ask", { ...SENDING, ...sending });
  return all;
}

/** The same, once they said yes. */
async function talking(given: Given = {}) {
  const all = await asked({}, given);
  void all.assistant.yes();
  await all.engine.gives("begin", { conversation: "5f0c" });
  const says = async (text: string) => {
    all.assistant.type(text);
    void all.assistant.say();
    await settled();
    return all.engine.of("turn").at(-1);
  };
  const last = () => all.assistant.state.talk?.turns.at(-1);
  return { ...all, says, last };
}

test("choosing a model asks what would be sent, and begins nothing", async () => {
  const { engine, state } = await asked();
  expect(state().step).toEqual({ kind: "asked", sending: SENDING, busy: false });
  expect(engine.requests.map((one) => [one.method, one.params])).toEqual([
    ["assistant/ask", { folder: FOLDER, model: "mistral/large", leave_out: [] }],
  ]);
});

test("a yes begins the conversation, and sends nothing of the paper", async () => {
  const { engine, state } = await talking();
  expect(state().talk).toMatchObject({ name: "5f0c", sending: SENDING, turns: [], over: false });
  expect(engine.requests.map((one) => one.method)).toEqual(["assistant/ask", "assistant/begin"]);
});

test.each([
  ["the engine says why nothing may go", { stops: ["the custodian says no"], fingerprint: null }],
  ["there is a reason with a fingerprint", { stops: ["the custodian says no"] }],
  ["there is nothing to agree to", { fingerprint: null }],
  ["its provider has no key", { to: LAB }],
])("there is no yes where %s", async (_, change) => {
  const { assistant, engine } = await asked(change);
  await assistant.yes();
  expect(engine.of("begin")).toEqual([]);
});

test("a model of this computer needs no key", async () => {
  const { assistant, engine } = await asked({ to: HERE }, { keys: [] });
  void assistant.yes();
  expect(engine.of("begin")).toHaveLength(1);
});

test("what is left out is asked for anew, and there is no yes until it is known", async () => {
  const { assistant, engine, state } = await asked();
  void assistant.leaveOut("code", true);
  expect(state().step).toMatchObject({ kind: "asked", busy: true });
  await assistant.yes();
  expect(engine.of("begin")).toEqual([]);
  await engine.gives("ask", { ...SENDING, ...without("code") });
  expect(engine.of("ask").at(-1)?.params.leave_out).toEqual(["code"]);
  void assistant.leaveOut("code", false);
  await settled();
  expect(engine.of("ask").at(-1)?.params.leave_out).toEqual([]);
});

test("what the custodian keeps back is not said to be left out by the person", async () => {
  const { assistant, engine } = await asked(without("code", "custodian"));
  void assistant.again();
  expect(engine.of("ask").at(-1)?.params.leave_out).toEqual([]);
});

test("the answer about a model that was chosen before is not taken for the last one's", async () => {
  const { assistant, engine, state } = made();
  void assistant.choose("mistral/large");
  void assistant.choose("lab/a-model");
  const [first, second] = engine.of("ask");
  second?.answer({ kind: "given", value: { ...SENDING, model: "lab/a-model" } });
  first?.answer({ kind: "given", value: SENDING });
  await settled();
  expect(state().step).toMatchObject({ sending: { model: "lab/a-model" } });
});

test("a question the engine cannot make says why, and leads back to the models", async () => {
  const { assistant, engine, state } = made();
  void assistant.choose("mistral/large");
  const got = { kind: "refused", code: -32602, said: "paper.yaml: no", data: null } as const;
  await engine.answers("ask", got);
  expect(state()).toMatchObject({
    step: { kind: "choosing" },
    trouble: { kind: "not-given", got },
  });
});

test("a conversation the engine does not begin says why, and the question stays", async () => {
  const { assistant, engine, state } = await asked();
  void assistant.yes();
  const got = { kind: "refused", code: -32602, said: "Ollama did not answer", data: null } as const;
  await engine.answers("begin", got);
  expect(state()).toMatchObject({
    step: { kind: "asked", busy: false },
    talk: null,
    trouble: { kind: "not-given", got },
  });
});

test("each turn gives the yes, what is left out, the letters and where the key is", async () => {
  const all = await asked(without("code"));
  void all.assistant.yes();
  await all.engine.gives("begin", { conversation: "5f0c" });
  all.assistant.type("  Are the Methods complete?\n");
  void all.assistant.say();
  expect(all.engine.of("turn").at(-1)?.params).toEqual({
    conversation: "5f0c",
    model: "mistral/large",
    said: "Are the Methods complete?",
    agreed: "b".repeat(64),
    leave_out: ["code"],
    letters: [],
    keys: [KEY],
  });
  expect(all.state().draft).toBe("");
});

test("an empty message is not sent", async () => {
  const { says, engine } = await talking();
  await says(" \n ");
  expect(engine.of("turn")).toEqual([]);
});

test("a turn shows words and tools as they come, and then how it ended", async () => {
  const { says, engine, last, state } = await talking();
  const turn = await says("論文?");
  expect(state().talk?.doing).toBe("answering");
  for (const one of [words("Let me "), words("look."), asks("1"), answers("1"), words("412.")]) {
    turn?.tell(one);
  }
  expect(last()?.pieces).toMatchObject([
    { kind: "words", text: "Let me look." },
    { kind: "tool", tool: "read_text", answer: { line: "Methods", failed: false } },
    { kind: "words", text: "412." },
  ]);
  await engine.gives("turn", ended("answered"));
  expect(last()).toMatchObject({ said: "論文?", ended: { how: "answered" } });
  expect(state().talk?.doing).toBeNull();
});

test("one turn at a time", async () => {
  const { says, engine } = await talking();
  await says("one");
  await says("two");
  expect(engine.of("turn")).toHaveLength(1);
});

test("Stop asks the engine once, and the turn ends when it says so", async () => {
  const { says, assistant, engine, state, last } = await talking();
  await says("one");
  assistant.stop();
  assistant.stop();
  expect(engine.of("stop").map((one) => one.params)).toEqual([{ conversation: "5f0c" }]);
  expect(state().talk?.doing).toBe("stopping");
  await engine.gives("turn", ended("stopped", { waits: true }));
  expect(last()?.ended).toMatchObject({ how: "stopped" });
  assistant.stop();
  expect(engine.of("stop")).toHaveLength(1);
});

test("gone on with, the turn says nothing more, and half an answer gives way to the new one", async () => {
  const { says, assistant, engine, last, state } = await talking();
  (await says("one"))?.tell(words("We inclu"));
  await engine.gives("turn", ended("stopped", { waits: true }));
  assistant.type("typed meanwhile");
  void assistant.goOn();
  expect(engine.of("turn").at(-1)?.params.said).toBeNull();
  expect(state().draft).toBe("typed meanwhile");
  expect(state().talk?.turns).toHaveLength(1);
  const again = engine.of("turn").at(-1);
  again?.tell(words("\n"));
  expect(last()?.pieces).toMatchObject([{ kind: "words", text: "We inclu" }]);
  again?.tell(words("We included"));
  expect(last()?.pieces).toMatchObject([{ kind: "words", text: "\nWe included" }]);
});

test("a turn with nothing that waits is not gone on with", async () => {
  const { says, assistant, engine } = await talking();
  await says("one");
  await engine.gives("turn", ended("declined"));
  await assistant.goOn();
  expect(engine.of("turn")).toHaveLength(1);
});

test.each([
  ["it says no", { kind: "given", value: ended("refused", { kind: "not-agreed", why: "no" }) }],
  ["it cannot read it", { kind: "refused", code: -32602, said: "no", data: null }],
  ["the paper is somebody else's", { kind: "refused", code: -32006, said: "no", data: null }],
  ["a key is missing", { kind: "unsent", fault: { code: "no-key", quoted: "X" } }],
] as const)("where nothing was sent, since %s, the words go back to be sent", async (_, answer) => {
  const { says, assistant, engine, state } = await talking();
  await says("one");
  await engine.gives("turn", ended("answered"));
  await says("two");
  assistant.type("three");
  await engine.answers("turn", answer);
  expect(state().talk?.turns.map((one) => one.said)).toEqual(["one"]);
  expect(state()).toMatchObject({ draft: "two\n\nthree", talk: { doing: null } });
  expect(state().trouble).not.toBeNull();
});

test("a turn that went on and was refused is as it was", async () => {
  const { says, assistant, engine, last, state } = await talking();
  (await says("one"))?.tell(words("We inclu"));
  await engine.gives("turn", ended("stopped", { waits: true }));
  const before = last();
  void assistant.goOn();
  await engine.gives("turn", ended("refused", { kind: "auth", why: "no key was given" }));
  expect(last()).toEqual(before);
  expect(state()).toMatchObject({ draft: "", trouble: { kind: "refused", reason: "auth" } });
});

test.each([
  ["stopped", { kind: "lost" }, { how: "lost" }],
  [
    "failed over it",
    { kind: "refused", code: -32603, said: "KeyError", data: null },
    { how: "not-known", why: "KeyError" },
  ],
  ["answered what cannot be read", { kind: "unreadable" }, { how: "not-known", why: "" }],
] as const)(
  "where the engine %s, what was said stays, since it can have gone",
  async (_, answer, how) => {
    const { says, engine, last, state } = await talking();
    await says("one");
    await engine.answers("turn", answer as never);
    expect(last()).toMatchObject({ said: "one", ended: how });
    expect(state()).toMatchObject({ draft: "", trouble: null });
  },
);

test("an engine that stops takes the conversation with it, and the next begins anew", async () => {
  const { says, assistant, engine, state } = await talking();
  await says("one");
  await engine.gives("turn", ended("answered"));
  engine.becomes("starting");
  expect(state().talk).toMatchObject({ over: true, turns: [{ said: "one" }] });
  engine.becomes("ready");
  await says("two");
  expect(engine.of("turn")).toHaveLength(1);
  void assistant.fresh();
  await engine.gives("ask", SENDING);
  // There is nothing there to end.
  expect(engine.of("end")).toEqual([]);
  void assistant.yes();
  await engine.gives("begin", { conversation: "77aa" });
  expect(state().talk).toMatchObject({ name: "77aa", over: false, turns: [] });
});

test("a conversation begun anew is asked about again, and the engine forgets the last", async () => {
  const { says, assistant, engine, state } = await talking();
  await says("one");
  await engine.gives("turn", ended("answered"));
  void assistant.fresh();
  expect(engine.of("end").map((one) => one.params)).toEqual([{ conversation: "5f0c" }]);
  expect(state().talk).toBeNull();
  await engine.gives("ask", SENDING);
  expect(state().step.kind).toBe("asked");
});

test("another model is another yes, and the same conversation goes on under it", async () => {
  const { says, assistant, engine, state } = await talking();
  await says("one");
  await engine.gives("turn", ended("no-tools", { waits: true }));
  assistant.another();
  void assistant.choose("mistral/small");
  await assistant.goOn();
  expect(engine.of("turn")).toHaveLength(1);
  const small = { ...SENDING, model: "mistral/small", fingerprint: "d".repeat(64) };
  await engine.gives("ask", small);
  void assistant.yes();
  await settled();
  expect(engine.of("begin")).toHaveLength(1);
  expect(state().talk?.turns).toHaveLength(1);
  void assistant.goOn();
  expect(engine.of("turn").at(-1)?.params).toMatchObject({
    conversation: "5f0c",
    model: "mistral/small",
    agreed: small.fingerprint,
    said: null,
  });
});

test("while a turn is under way there is no other model, and no other conversation", async () => {
  const { says, assistant, engine, state } = await talking();
  await says("one");
  assistant.another();
  await assistant.choose("lab/a-model");
  await assistant.fresh();
  expect(state().step.kind).toBe("talking");
  expect(engine.of("ask")).toHaveLength(1);
  expect(engine.of("end")).toEqual([]);
});

test("the conversation goes with the project, and nothing of it is heard after", async () => {
  const { says, engine, project, state } = await talking();
  const turn = await says("one");
  project.open("C:/papers/two");
  expect(engine.of("end").map((one) => one.params)).toEqual([{ conversation: "5f0c" }]);
  const fresh = { folder: "C:/papers/two", talk: null, draft: "", agreed: [], trouble: null };
  expect(state()).toMatchObject(fresh);
  turn?.tell(words("late"));
  await engine.gives("turn", ended("refused", { kind: "not-agreed", why: "no" }));
  expect(state()).toMatchObject(fresh);
});

test("one that is begun as the project is closed is ended", async () => {
  const { assistant, engine, project, state } = await asked();
  void assistant.yes();
  project.open(null);
  await engine.gives("begin", { conversation: "5f0c" });
  expect(engine.of("end").map((one) => one.params)).toEqual([{ conversation: "5f0c" }]);
  expect(state().talk).toBeNull();
});

test("the letter of each round is asked about apart, and goes with no turn before its own yes", async () => {
  const { assistant, engine, says, state, jobs } = await talking({ rounds: [1, 2] });
  expect(jobs.at(-1)).toEqual({ command: "respond", values: { json: true }, folder: FOLDER });
  const [one, two] = engine.of("ask-letter");
  expect([one?.params, two?.params]).toEqual([
    { folder: FOLDER, model: "mistral/large", round: 1 },
    { folder: FOLDER, model: "mistral/large", round: 2 },
  ]);
  const second = { ...LETTER, round: 2, fingerprint: "e".repeat(64) };
  one?.answer({ kind: "given", value: LETTER });
  two?.answer({ kind: "given", value: second });
  await settled();
  expect(state().talk?.letters).toEqual([LETTER, second]);
  expect((await says("one"))?.params.letters).toEqual([]);
  await engine.gives("turn", ended("answered"));
  assistant.yesToLetter(second);
  expect((await says("two"))?.params.letters).toEqual([{ round: 2, agreed: second.fingerprint }]);
});

test("a yes to a letter holds for what it was given to, and not for another provider", async () => {
  const { assistant, engine, says } = await talking({ rounds: [1] });
  await engine.gives("ask-letter", LETTER);
  assistant.yesToLetter(LETTER);
  void assistant.fresh();
  await engine.gives("ask", SENDING);
  void assistant.yes();
  await engine.gives("begin", { conversation: "77aa" });
  await engine.gives("ask-letter", { ...LETTER, to: LAB, fingerprint: "f".repeat(64) });
  expect((await says("one"))?.params.letters).toEqual([]);
});

/** A conversation that was given a letter the person said yes to, and has something left to do. */
async function givenTheLetter() {
  const given: Given = {
    rounds: [1],
    keys: [KEY, { variable: "LAB_KEY", address: LAB.base_url }],
  };
  const all = await talking(given);
  await all.engine.gives("ask-letter", LETTER);
  all.assistant.yesToLetter(LETTER);
  await all.says("one");
  await all.engine.gives("turn", ended("steps", { waits: true }));
  /** The person goes on with another model, before the engine has said anything of the letters. */
  const others = async (sending: object) => {
    all.assistant.another();
    void all.assistant.choose("mistral/small");
    await all.engine.gives("ask", { ...SENDING, model: "mistral/small", ...sending });
    void all.assistant.yes();
    await settled();
  };
  const goesOn = async () => {
    void all.assistant.goOn();
    await settled();
    return all.engine.of("turn").at(-1)?.params.letters;
  };
  return { ...all, given, others, goesOn };
}
const AGREED = [{ round: 1, agreed: LETTER.fingerprint }];

test("a letter that was agreed to goes on with another model of the same provider at once", async () => {
  const { others, goesOn, engine, state } = await givenTheLetter();
  await others({});
  expect(engine.of("ask-letter")).toHaveLength(2);
  // What is asked about it meanwhile names the model that would read it.
  expect(state().talk?.letters).toEqual([{ ...LETTER, model: "mistral/small" }]);
  expect(await goesOn()).toEqual(AGREED);
});

test.each([
  ["another provider", LAB],
  ["the same address, from which it is passed on", { ...MISTRAL, goes: "passed-on" }],
])("it does not go to %s", async (_, to) => {
  const { others, goesOn, state } = await givenTheLetter();
  await others({ to });
  expect(state().talk?.letters).toEqual([]);
  expect(await goesOn()).toEqual([]);
});

test("a letter that was agreed to goes again with the provider the person comes back to", async () => {
  const { others, goesOn, state } = await givenTheLetter();
  await others({ to: LAB });
  await others({});
  expect(state().talk?.letters).toEqual([{ ...LETTER, model: "mistral/small" }]);
  expect(await goesOn()).toEqual(AGREED);
});

test.each([
  ["what rounds there are", null],
  ["what is asked about one", [1]],
])("where the engine no longer says %s, what it said before holds", async (_, now) => {
  const { others, goesOn, engine, state, given } = await givenTheLetter();
  given.rounds = now;
  await others({});
  if (now) {
    const got = { kind: "refused", code: -32602, said: "no", data: null } as const;
    await engine.answers("ask-letter", got);
  }
  expect(state().talk?.letters).toEqual([{ ...LETTER, model: "mistral/small" }]);
  expect(await goesOn()).toEqual(AGREED);
});

test("a letter that may not go is not said yes to, and says why", async () => {
  const { assistant, engine, says, state } = await talking({ rounds: [1] });
  const kept = { ...LETTER, fingerprint: null, stops: ["the custodian says no"] };
  await engine.gives("ask-letter", kept);
  expect(state().talk?.letters).toEqual([kept]);
  assistant.yesToLetter(kept);
  expect(assistant.isAgreed(kept)).toBe(false);
  expect((await says("one"))?.params.letters).toEqual([]);
});

test.each([
  ["what rounds there are", null, undefined],
  ["what is asked about one", [1], { kind: "refused", code: -32602, said: "no", data: null }],
] as const)("where the engine does not say %s, that is known", async (_, rounds, answer) => {
  const { engine, state } = await talking({ rounds: rounds as number[] | null });
  if (answer) await engine.answers("ask-letter", answer);
  expect(state().talk?.letters).toBeNull();
});

test("a page that goes with the engine is one the person was at, and one they left is not", () => {
  const { assistant, engine } = made();
  assistant.enter();
  engine.becomes("starting");
  assistant.leave();
  expect(assistant.here).toBe(true);
  engine.becomes("ready");
  assistant.leave();
  expect(assistant.here).toBe(false);
});

const told = (...events: Parameters<typeof heard>[1][]) =>
  events.reduce(heard, begun("one", "mistral/large"));

test("a tool that waits says for what, until it begins", () => {
  const waiting = told(asks("1"), { event: "tool-waits", call: "1", command: "build" });
  expect(waiting.pieces).toMatchObject([{ waits: "build", answer: null }]);
  expect(heard(waiting, { event: "tool-begins", call: "1" }).pieces).toMatchObject([
    { waits: null },
  ]);
});

test("a name that a server gives twice is of the later use", () => {
  const { pieces } = told(
    asks("1"),
    answers("1"),
    asks("1", "check"),
    answers("1", { text: "two" }),
  );
  expect(pieces).toMatchObject([
    { tool: "read_text", answer: { text: answers("1").event && expect.stringContaining("412") } },
    { tool: "check", answer: { text: "two" } },
  ]);
});

test("the tokens of each request are added up, and none is none", () => {
  const counted = (sent: number | null, received: number | null) =>
    ({ event: "counted", sent, received }) as const;
  expect(told(counted(null, null))).toMatchObject({ sent: null, received: null });
  expect(told(counted(100, 5), counted(null, 7), counted(200, null))).toMatchObject({
    sent: 300,
    received: 12,
  });
});

test("a turn that ended in a tool goes on after it, and keeps what it said before", () => {
  const turn: Turn = { ...told(words("Let me look."), asks("1"), answers("1")), ended: null };
  const { pieces } = heard(resumed(turn, turn.model), words("412."));
  expect(pieces).toMatchObject([{ text: "Let me look." }, { kind: "tool" }, { text: "412." }]);
});

test("half an answer stays where the new one has a tool first", () => {
  const turn = heard(resumed(told(words("We inclu")), "mistral/small"), asks("1"));
  expect(heard(turn, words("412.")).pieces).toMatchObject([
    { text: "We inclu", model: "mistral/large" },
    { kind: "tool", model: "mistral/small" },
    { text: "412.", model: "mistral/small" },
  ]);
});

test("the yes of a turn is what the engine gave for it", async () => {
  const { says } = await talking();
  expect((await says("one"))?.params.agreed).toBe(FINGERPRINT);
});
