import "vscode-jsonrpc/node";
import { expect, test, vi } from "vitest";
import {
  AssistantCalls,
  isUnsent,
  roundsOf,
  type TurnEvent,
  toolsOf,
} from "../../src/engine/assistant.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { Session } from "../../src/engine/session.ts";
import { ASSISTANT, answers, asks, ended, LETTER, SENDING, words } from "../support/assistant.ts";
import { DOCUMENT, StandInShell } from "../support/shell.ts";

const KEY = { variable: "MISTRAL_API_KEY", address: "https://api.mistral.ai/v1" };
const ASKED = {
  conversation: "5f0c",
  model: "mistral/large",
  said: "Are the Methods complete?",
  agreed: "a fingerprint",
  leave_out: ["code"],
  letters: [{ round: 1, agreed: "another" }],
  keys: [KEY],
};

/** The calls, with an engine that answers what the test makes it. */
async function connected() {
  const shell = new StandInShell();
  const session = new Session(shell);
  session.start();
  await vi.waitFor(() => expect(session.state.kind).toBe("ready"));
  const sent = () =>
    shell.latest.sent.map((one) => JSON.parse(one)).filter((one) => one.method !== "capabilities");
  const says = (message: object) =>
    shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
  /** Answers the last request, once it is there. */
  const gives = async (answer: object, count = 1) => {
    await vi.waitFor(() => expect(sent()).toHaveLength(count));
    says({ id: sent().at(-1).id, ...answer });
  };
  return { calls: new AssistantCalls(session), session, shell, sent, says, gives };
}

test("the engine is asked what would be sent, for a model and with what is left out", async () => {
  const { calls, sent, gives } = await connected();
  const got = calls.ask("C:/papers/論文", "mistral/large", ["code"]);
  await gives({ result: SENDING });
  expect(await got).toEqual({ kind: "given", value: SENDING });
  expect(sent()).toMatchObject([
    {
      method: "assistant/ask",
      params: { folder: "C:/papers/論文", model: "mistral/large", leave_out: ["code"] },
    },
  ]);
});

test("the letter of a round has a question of its own", async () => {
  const { calls, sent, gives } = await connected();
  const got = calls.askLetter("C:/papers/論文", "mistral/large", 2);
  await gives({ result: LETTER });
  expect(await got).toEqual({ kind: "given", value: LETTER });
  expect(sent()[0]).toMatchObject({ method: "assistant/ask-letter", params: { round: 2 } });
});

test("a document of another number is not read as this one", async () => {
  const { calls, gives } = await connected();
  const got = calls.ask("C:/papers/one", "mistral/large", []);
  await gives({ result: { ...SENDING, schema: "manuscript-guard/assistant-sending/2" } });
  expect(await got).toEqual({ kind: "unreadable" });
});

test("a turn gives all that the engine keeps none of, and its key goes by the shell", async () => {
  const { calls, shell, sent, gives } = await connected();
  const got = calls.turn(ASKED, () => {});
  await gives({ result: ended("answered") });
  expect(await got).toMatchObject({ kind: "given", value: { how: "answered", waits: false } });
  expect(sent()[0]).toMatchObject({ method: "assistant/turn", params: ASKED });
  expect(shell.keyed).toHaveLength(1);
});

test("a turn that needs no key names none", async () => {
  const { calls, shell, sent } = await connected();
  void calls.turn({ ...ASKED, keys: [] }, () => {});
  await vi.waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0].params).not.toHaveProperty("keys");
  expect(shell.keyed).toEqual([]);
});

test("a turn tells what it does, and hears nothing of another", async () => {
  const { calls, sent, says, gives } = await connected();
  const [first, second]: [TurnEvent[], TurnEvent[]] = [[], []];
  const got = calls.turn(ASKED, (event) => first.push(event));
  void calls.turn({ ...ASKED, conversation: "77aa" }, (event) => second.push(event));
  await vi.waitFor(() => expect(sent()).toHaveLength(2));
  const [a, b] = sent().map((one) => one.id);
  const tells = (id: number, event: object) =>
    says({ method: "assistant/event", params: { id, conversation: "5f0c", ...event } });
  const all = [words("論文"), asks("1"), answers("1")];
  for (const one of all) tells(a, one);
  tells(b, words("another"));
  says({ id: a, result: ended("answered") });
  await got;
  tells(a, words("too late"));
  expect(first).toMatchObject(all);
  expect(second).toMatchObject([words("another")]);
  await gives({ result: ended("answered") }, 2);
});

test("an event the app does not know, or of another shape, is let go", async () => {
  const { calls, sent, says } = await connected();
  const heard: TurnEvent[] = [];
  void calls.turn(ASKED, (event) => heard.push(event));
  await vi.waitFor(() => expect(sent()).toHaveLength(1));
  for (const event of [
    { event: "proposed", text: "a change" },
    { event: "words", text: 7 },
    { event: "toString" },
    { event: "tool-answered", call: "1", tool: "check", text: "x", found: "none" },
    words("known"),
  ]) {
    says({ method: "assistant/event", params: { id: sent()[0].id, ...event } });
  }
  await vi.waitFor(() => expect(heard).not.toEqual([]));
  expect(heard).toMatchObject([words("known")]);
});

test("an ending the app does not know is not taken for one it knows", async () => {
  const { calls, gives } = await connected();
  const got = calls.turn(ASKED, () => {});
  await gives({ result: ended("proposed") });
  expect(await got).toEqual({ kind: "unreadable" });
});

test("why there is no answer says whether anything was sent", async () => {
  const { calls, session, shell, gives } = await connected();
  const refused = async (code: number, count: number) => {
    const got = calls.turn(ASKED, () => {});
    await gives({ error: { code, message: "no" } }, count);
    const answer = await got;
    if (answer.kind === "given") throw new Error("it was answered");
    expect(answer).toMatchObject({ kind: "refused", said: "no" });
    return isUnsent(answer);
  };
  expect(await refused(-32602, 1)).toBe(true);
  expect(await refused(-32001, 2)).toBe(true);
  // The paper is somebody else's.
  expect(await refused(-32006, 3)).toBe(true);
  // It failed over it, at a moment nobody knows.
  expect(await refused(-32603, 4)).toBe(false);
  shell.keyless = { code: "no-key", quoted: "MISTRAL_API_KEY" };
  const unsent = await calls.turn(ASKED, () => {});
  expect(unsent).toEqual({ kind: "unsent", fault: shell.keyless });
  expect(unsent.kind !== "given" && isUnsent(unsent)).toBe(true);
  shell.keyless = undefined;
  const got = calls.turn(ASKED, () => {});
  shell.latest.say({ kind: "ended", status: 3, broken: null });
  const lost = await got;
  expect(lost).toEqual({ kind: "lost" });
  expect(lost.kind !== "given" && isUnsent(lost)).toBe(false);
  await vi.waitFor(() => expect(session.state.kind).toBe("stopped"));
  expect(await calls.begin("C:/papers/one", "mistral/large")).toEqual({ kind: "lost" });
});

test("a conversation is begun, stopped and ended by its name", async () => {
  const { calls, sent, gives } = await connected();
  const got = calls.begin("C:/papers/one", "mistral/large");
  await gives({ result: { conversation: "5f0c" } });
  expect(await got).toEqual({ kind: "given", value: "5f0c" });
  calls.stop("5f0c");
  calls.end("5f0c");
  await vi.waitFor(() =>
    expect(sent().slice(1)).toMatchObject([
      { method: "assistant/stop", params: { conversation: "5f0c" } },
      { method: "assistant/end", params: { conversation: "5f0c" } },
    ]),
  );
});

test("the assistant is there where the engine has every request of it, and no sooner", () => {
  const has = (assistant?: object) =>
    toolsOf({ ...DOCUMENT, assistant } as unknown as Capabilities);
  expect(has(ASSISTANT)?.get("read_text")).toBe("Read the paper's text");
  expect(has()).toBeNull();
  expect(has({ ...ASSISTANT, requests: ASSISTANT.requests.slice(1) })).toBeNull();
});

test("the rounds of a paper are read by their numbers", () => {
  const schema = "manuscript-guard/respond/1";
  expect(roundsOf({ schema, rounds: [{ round: 1 }, { round: 3 }] })).toEqual([1, 3]);
  expect(roundsOf({ schema: "manuscript-guard/respond/2", rounds: [{ round: 1 }] })).toBeNull();
});
