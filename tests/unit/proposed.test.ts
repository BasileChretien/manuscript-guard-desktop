import { expect, test } from "vitest";
import { AssistantCalls, type TurnEvent, toolsOf } from "../../src/engine/assistant.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import type { Talked } from "../../src/engine/client.ts";
import { isGone, Proposing, readProposal } from "../../src/engine/proposed.ts";
import { ASSISTANT, answers, ended } from "../support/assistant.ts";
import { ASK, NOTHING, PROPOSAL, proposes, TWO, warned } from "../support/proposed.ts";

/** An engine that gives this answer, and remembers what it was asked. */
function answering(answer: Talked) {
  const asked: { request: string; params: object }[] = [];
  const talk = async (request: string, params: object) => {
    asked.push({ request, params });
    return answer;
  };
  return { proposing: new Proposing({ talk }), asked };
}
const given = (value: unknown): Talked => ({ kind: "given", value });
const refused = (code: number, data: unknown = null): Talked => ({
  ...{ kind: "refused", code, said: "the engine says why", data },
});

test("a change is read with all that the page shows of it", () => {
  const read = readProposal(warned);
  expect(read).toMatchObject({
    id: PROPOSAL.proposal,
    file: PROPOSAL.file,
    section: "Methods",
    passage: "We counted.",
    words: "We counted twice.",
    parts: PROPOSAL.parts,
    why: "It says how often.",
    purpose: "editing",
  });
  expect(read?.report.findings.map((one) => one.message)).toEqual([
    "The name I21 is not in the new words.",
  ]);
  expect(readProposal({ ...PROPOSAL, why: null, section: null })).toMatchObject({
    why: null,
    section: null,
  });
});

test.each([
  ["no words", { words: undefined }],
  ["a purpose the app has no words for", { purpose: "summary" }],
  ["parts that are not its passage", { parts: [{ was: "We asked.", now: "We counted twice." }] }],
  ["parts that are not its words", { parts: [{ was: "We counted.", now: "We asked." }] }],
  ["a part with one side", { parts: [{ was: "We counted." }] }],
  ["a finding that cannot be read", { report: { ok: true, findings: [{ code: "one" }] } }],
  ["no report", { report: null }],
])("a change with %s is not shown as if it were read", (_what, change) => {
  expect(readProposal({ ...PROPOSAL, ...change })).toBeNull();
});

test("a turn gives the change of a tool, says of one it cannot read that it cannot, and of none nothing", async () => {
  const heard: TurnEvent[] = [];
  const { proposal: _none, ...before } = answers("3") as Extract<
    TurnEvent,
    { event: "tool-answered" }
  >;
  const talk = async (_request: string, _params: object, on?: (event: unknown) => void) => {
    on?.(proposes(PROPOSAL, "1"));
    on?.(proposes({ ...PROPOSAL, words: 3 }, "2"));
    on?.(before);
    on?.(answers("4"));
    return given(ended("answered"));
  };
  await new AssistantCalls({ talk }).turn({ keys: [] } as never, (event) => heard.push(event));
  expect(heard.map((one) => "proposal" in one && one.proposal)).toEqual([
    readProposal(PROPOSAL),
    "unreadable",
    null,
    null,
  ]);
});

test("accepting gives the text on the screen, the words and what it is for", async () => {
  const { proposing, asked } = answering(
    given({ file: "manuscript/main.md", text: "after", digest: "2", taken: "in part" }),
  );
  const typed = { text: "before", digest: "1" };
  expect(await proposing.accept("id", typed, "They counted.", "drafting")).toEqual({
    ...{ kind: "taken", text: "after", digest: "2", how: "in part" },
  });
  expect(asked).toEqual([
    {
      request: "assistant/accept",
      params: { proposal: "id", ...typed, words: "They counted.", purpose: "drafting" },
    },
  ]);
});

test.each([
  ["the file is another", refused(-32003, { digest: "3" }), { kind: "changed", digest: "3" }],
  ["the file is gone", refused(-32003, { digest: null }), { kind: "changed", digest: null }],
  [
    "the file is another, and the engine does not say which",
    refused(-32003),
    { kind: "unreadable" },
  ],
  [
    "a rule stops it",
    refused(-32005, { why: "facts", report: warned.report }),
    { kind: "not-taken", why: "facts", said: "the engine says why", report: { ok: true } },
  ],
  [
    "a rule stops it, with a comparison that cannot be read",
    refused(-32005, { why: "facts", report: { ok: 1 } }),
    { kind: "not-taken", why: "facts", report: null },
  ],
  ["it could not be written", refused(-32004), { kind: "refused", said: "the engine says why" }],
  ["the engine stopped", { kind: "lost" } as Talked, { kind: "lost" }],
  ["the answer is another", given({ text: "after" }), { kind: "unreadable" }],
  [
    "it was taken in a way the app does not know",
    given({ text: "after", digest: "2", taken: "twice" }),
    { kind: "unreadable" },
  ],
])("where %s, accepting says so", async (_what, answer, got) => {
  const { proposing } = answering(answer);
  expect(await proposing.accept("id", { text: "", digest: "" }, null, null)).toMatchObject(got);
});

test("a change that is no longer there to be answered is told from one a rule stops", async () => {
  const gone = refused(-32005, { why: "gone", report: null });
  const accepted = await answering(gone).proposing.accept(
    "id",
    { text: "", digest: "" },
    null,
    null,
  );
  const left = await answering(gone).proposing.refuse("id");
  expect([accepted, left].map((one) => one !== null && isGone(one))).toEqual([true, true]);
  const facts = refused(-32005, { why: "facts", report: null });
  const stopped = await answering(facts).proposing.accept(
    "id",
    { text: "", digest: "" },
    null,
    null,
  );
  expect(isGone(stopped)).toBe(false);
});

test("leaving one out, and an answer to what was left, are done where the engine says nothing", async () => {
  const { proposing, asked } = answering(given(null));
  expect(await proposing.refuse("id")).toBeNull();
  expect(await proposing.settle("C:/papers/論文", "one", false)).toBeNull();
  expect(asked).toEqual([
    { request: "assistant/refuse", params: { proposal: "id" } },
    {
      request: "assistant/settle",
      params: { folder: "C:/papers/論文", change: "one", is_in: false },
    },
  ]);
  expect(await answering(refused(-32004)).proposing.refuse("id")).toMatchObject({
    kind: "refused",
  });
});

test("what an engine that stopped had left is read whole, or not at all", async () => {
  const left = { ...NOTHING, settled: 1, offered: [TWO], asks: [ASK], unread: ["a.md"] };
  const { proposing } = answering(given(left));
  expect(await proposing.unfinished("C:/papers/論文")).toEqual({
    kind: "given",
    value: {
      offered: [readProposal(TWO)],
      asks: [
        {
          ...{ change: ASK.change, file: ASK.file, section: "Methods", on: "2026-12-29" },
          ...{ passage: ASK.passage, words: ASK.words },
        },
      ],
      unread: ["a.md"],
    },
  });
  for (const other of [
    { ...left, offered: [{ ...TWO, words: null }] },
    { ...left, asks: [{ ...ASK, words: null }] },
    { ...left, unread: [3] },
    { settled: 0 },
    null,
  ]) {
    expect(await answering(given(other)).proposing.unfinished("C:/papers/論文")).toEqual({
      kind: "unreadable",
    });
  }
});

test("an engine that proposes nothing has no assistant here", () => {
  const capable = (requests: string[]) =>
    ({ assistant: { ...ASSISTANT, requests } }) as unknown as Capabilities;
  expect(toolsOf(capable(ASSISTANT.requests))).not.toBeNull();
  for (const one of ["accept", "refuse", "unfinished", "settle"]) {
    const without = ASSISTANT.requests.filter((name) => name !== `assistant/${one}`);
    expect(toolsOf(capable(without)), one).toBeNull();
  }
});
