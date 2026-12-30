import { expect, test } from "vitest";
import { Assistant } from "../../src/assistant/assistant.ts";
import type { NotTaken } from "../../src/assistant/proposals.ts";
import { type Offer, Proposals, piecesOf, wordsOf } from "../../src/assistant/proposals.ts";
import type { Outcome, Talked } from "../../src/engine/client.ts";
import { Proposing, readProposal } from "../../src/engine/proposed.ts";
import type { ReadText } from "../../src/engine/texts.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import { Providers } from "../../src/settings/providers.ts";
import { Store } from "../../src/settings/store.ts";
import type { Took } from "../../src/write/open-text.ts";
import { ended, SENDING, StandInEngine, settled } from "../support/assistant.ts";
import { StandInKeys } from "../support/keys.ts";
import { ASK, NOTHING, PROPOSAL, proposes, TWO } from "../support/proposed.ts";

const ROOT = "C:/papers/論文";
const TYPED: ReadText = { text: "We counted.", digest: "1" };
const TAKEN = { text: "We counted twice.", digest: "2", taken: "as proposed" };
const read = (value: object) => {
  const proposal = readProposal(value);
  if (!proposal) throw new Error("the test's own change cannot be read");
  return proposal;
};
const refused = (code: number, data: unknown = null): Talked => ({
  ...{ kind: "refused", code, said: "the engine says why", data },
});

/** A text that is open, or that gives `instead` where no change can go in it now. */
const text = (instead: NotTaken | null = null) => ({
  files: [] as string[],
  async take(file: string, write: (typed: ReadText) => Promise<Took>) {
    this.files.push(file);
    return instead ?? write(TYPED);
  },
});

/** The changes of a paper, with this one proposed in the conversation "5f0c" and the turn over. */
function offered(...each: object[]) {
  const engine = new StandInEngine();
  const proposals = new Proposals(new Proposing(engine));
  for (const one of each) proposals.comes("5f0c", read(one));
  proposals.shown();
  const offer = (id = PROPOSAL.proposal): Offer => {
    const one = proposals.state.offers.find(({ proposal }) => proposal.id === id);
    if (!one) throw new Error(`${id} is not there`);
    return one;
  };
  return { engine, proposals, offer };
}

test("a change is written on the person's yes to it, and at no other time", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL);
  proposals.tick(PROPOSAL.proposal, 1, true);
  expect(engine.requests).toEqual([]);
  const its = text();
  const taking = proposals.take(PROPOSAL.proposal, its);
  expect(offer().doing).toBe("taking");
  await engine.gives("accept", TAKEN);
  await taking;
  expect(its.files).toEqual([PROPOSAL.file]);
  // Whole, as it was proposed: the engine is given nothing to compare.
  expect(engine.of("accept").map((one) => one.params)).toEqual([
    { proposal: PROPOSAL.proposal, ...TYPED, words: null, purpose: null },
  ]);
  expect(offer()).toMatchObject({ doing: null, answer: "as proposed", trouble: null });
  expect(proposals.waiting).toEqual([]);
  expect(proposals.state.last).toBe(PROPOSAL.proposal);
});

test("a second press while it is written is not a second yes", async () => {
  const { engine, proposals } = offered(PROPOSAL);
  const its = text();
  void proposals.take(PROPOSAL.proposal, its);
  void proposals.take(PROPOSAL.proposal, its);
  void proposals.leave(PROPOSAL.proposal);
  proposals.word(PROPOSAL.proposal, "Other words.");
  await engine.gives("accept", TAKEN);
  void proposals.take(PROPOSAL.proposal, its);
  void proposals.leave(PROPOSAL.proposal);
  expect(engine.requests.map((one) => one.method)).toEqual(["assistant/accept"]);
});

test("of two differences the person takes one, and the passage is given as it is to read", async () => {
  const { engine, proposals, offer } = offered(TWO);
  proposals.tick(TWO.proposal, 0, false);
  expect(wordsOf(offer(TWO.proposal))).toBe("We counted twice.");
  expect(piecesOf(offer(TWO.proposal))).toEqual([
    { was: "We", now: "We" },
    { was: " counted", now: " counted" },
    { was: "", now: " twice" },
    { was: ".", now: "." },
  ]);
  void proposals.take(TWO.proposal, text());
  await engine.gives("accept", { ...TAKEN, taken: "in part" });
  expect(engine.of("accept")[0]?.params.words).toBe("We counted twice.");
  expect(offer(TWO.proposal).answer).toBe("in part");
});

test("one taken again is taken as it was proposed", async () => {
  const { engine, proposals } = offered(TWO);
  proposals.tick(TWO.proposal, 0, false);
  proposals.tick(TWO.proposal, 0, false);
  proposals.tick(TWO.proposal, 0, true);
  void proposals.take(TWO.proposal, text());
  await settled();
  expect(engine.of("accept")[0]?.params.words).toBeNull();
});

test("the person's own words are given, with what the change is for", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL);
  proposals.word(PROPOSAL.proposal, "They counted.");
  proposals.isFor(PROPOSAL.proposal, "drafting");
  expect(piecesOf(offer())).toEqual([
    { was: "We", now: "They" },
    { was: " counted.", now: " counted." },
  ]);
  void proposals.take(PROPOSAL.proposal, text());
  await engine.gives("accept", { ...TAKEN, taken: "changed" });
  expect(engine.of("accept")[0]?.params).toMatchObject({
    words: "They counted.",
    purpose: "drafting",
  });
  expect(offer().answer).toBe("changed");
});

test("the words proposed are back with what was ticked", () => {
  const { proposals, offer } = offered(TWO);
  proposals.tick(TWO.proposal, 2, false);
  proposals.word(TWO.proposal, "");
  expect(wordsOf(offer(TWO.proposal))).toBe("");
  expect(piecesOf(offer(TWO.proposal))).toEqual([{ was: "We counted.", now: "" }]);
  proposals.word(TWO.proposal, null);
  expect(wordsOf(offer(TWO.proposal))).toBe("They counted.");
});

test("one that is left out writes nothing", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL);
  void proposals.leave(PROPOSAL.proposal);
  expect(offer().doing).toBe("leaving");
  await engine.gives("refuse", null);
  expect(offer()).toMatchObject({ doing: null, answer: "left-out" });
  expect(engine.requests.map((one) => one.method)).toEqual(["assistant/refuse"]);
});

test.each([
  ["a rule stops it", refused(-32005, { why: "facts", report: null }), "not-taken"],
  ["the file is another", refused(-32003, { digest: "3" }), "changed"],
  ["it cannot be written", refused(-32004), "refused"],
  ["the answer cannot be read", { kind: "given", value: {} } as Talked, "unreadable"],
])("where %s, the change still waits, and says why", async (_what, answer, kind) => {
  const { engine, proposals, offer } = offered(PROPOSAL);
  void proposals.take(PROPOSAL.proposal, text());
  await engine.answers("accept", answer);
  expect(offer()).toMatchObject({ doing: null, answer: null, trouble: { kind } });
  expect(proposals.waiting).toHaveLength(1);
  // What went wrong was with these words, and goes as they do.
  proposals.word(PROPOSAL.proposal, "Others.");
  expect(offer().trouble).toBeNull();
  void proposals.take(PROPOSAL.proposal, text());
  await engine.gives("accept", { ...TAKEN, taken: "changed" });
  expect(offer().answer).toBe("changed");
});

test("where the text has two versions, the engine is asked for nothing", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL);
  await proposals.take(PROPOSAL.proposal, text({ kind: "unsettled" }));
  expect(engine.requests).toEqual([]);
  expect(offer()).toMatchObject({ answer: null, trouble: { kind: "unsettled" } });
});

test("one the engine holds no more is off the page, whatever the answer was", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL, TWO);
  const gone = refused(-32005, { why: "gone", report: null });
  void proposals.take(PROPOSAL.proposal, text());
  await engine.answers("accept", gone);
  void proposals.leave(TWO.proposal);
  await engine.answers("refuse", gone);
  expect([offer().answer, offer(TWO.proposal).answer]).toEqual(["gone", "gone"]);
});

test("an engine that stops takes them with it, and does not say what it was writing", async () => {
  const { engine, proposals, offer } = offered(PROPOSAL, TWO);
  void proposals.take(PROPOSAL.proposal, text());
  await settled();
  proposals.lost();
  await engine.answers("accept", { kind: "lost" });
  expect([offer().answer, offer(TWO.proposal).answer]).toEqual(["not-known", "over"]);
  expect(proposals.waiting).toEqual([]);
});

test("of those that waited as the engine stopped, the last word is that they are over", () => {
  const { proposals, offer } = offered(PROPOSAL, TWO);
  proposals.word(TWO.proposal, "We counted by hand.");
  proposals.lost();
  expect(proposals.state.last).toBe(PROPOSAL.proposal);
  expect(offer(TWO.proposal)).toMatchObject({ answer: "over", own: "We counted by hand." });
});

test("where one of them was being written, that one is said, wherever it stood among them", async () => {
  const { proposals, offer } = offered(PROPOSAL, TWO);
  void proposals.take(TWO.proposal, text());
  await settled();
  proposals.lost();
  expect([offer().answer, offer(TWO.proposal).answer]).toEqual(["over", "not-known"]);
  // That none of them is in the text is not known.
  expect(proposals.state.last).toBe(TWO.proposal);
});

test("what an engine had left is asked of the next one, before anything else", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  await engine.gives("unfinished", {
    ...{ settled: 1, offered: [{ ...PROPOSAL, why: null }], asks: [ASK], unread: ["a.md"] },
  });
  expect(engine.of("unfinished")[0]?.params).toEqual({ folder: ROOT });
  expect(proposals.waiting).toMatchObject([{ talk: null, proposal: { why: null } }]);
  expect(proposals.state).toMatchObject({ asks: [{ change: ASK.change }], unread: ["a.md"] });
  // No conversation holds it, so none takes it along as it ends.
  proposals.forget("5f0c");
  expect(proposals.waiting).toHaveLength(1);
});

test("the answer about a project that was closed meanwhile is not of the next one", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  proposals.open("C:/papers/another");
  engine.of("unfinished")[0]?.answer({ kind: "given", value: { ...NOTHING, asks: [ASK] } });
  await settled();
  expect(proposals.state).toMatchObject({ root: "C:/papers/another", asks: [] });
});

test("the engine offers a change again once, and each answer that has one is kept", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  void proposals.look();
  const [first, second] = engine.of("unfinished");
  const again = [{ ...PROPOSAL, why: null }];
  first?.answer({ kind: "given", value: { ...NOTHING, offered: again, asks: [ASK] } });
  second?.answer({ kind: "given", value: NOTHING });
  await settled();
  expect(proposals.waiting).toHaveLength(1);
  // What it asks is as the last answer has it.
  expect(proposals.state.asks).toEqual([]);
});

test("a change that is offered again is there when its project is opened again", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  await engine.gives("unfinished", { ...NOTHING, offered: [{ ...PROPOSAL, why: null }] });
  proposals.open(null);
  expect(proposals.state.offers).toEqual([]);
  proposals.open("C:/papers/another");
  expect(proposals.state.offers).toEqual([]);
  proposals.open(ROOT);
  expect(proposals.waiting).toHaveLength(1);
  void proposals.leave(PROPOSAL.proposal);
  await engine.gives("refuse", null);
  proposals.open(null);
  proposals.open(ROOT);
  expect(proposals.state.offers).toEqual([]);
});

test("so is one the engine told of after its project was closed", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  proposals.open(null);
  await engine.gives("unfinished", { ...NOTHING, offered: [{ ...PROPOSAL, why: null }] });
  expect(proposals.state.offers).toEqual([]);
  proposals.open(ROOT);
  expect(proposals.waiting).toHaveLength(1);
  // With the engine that held it, it goes.
  proposals.open(null);
  proposals.lost();
  proposals.open(ROOT);
  expect(proposals.waiting).toEqual([]);
});

test("where the engine cannot say what was left, that is said until it can", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  await engine.answers("unfinished", refused(-32001));
  expect(proposals.state.failed).toMatchObject({ said: "the engine says why" });
  void proposals.look();
  await engine.gives("unfinished", NOTHING);
  expect(proposals.state.failed).toBeNull();
});

test("the person's word on a change nobody can tell of is asked once", async () => {
  const { engine, proposals } = offered();
  proposals.open(ROOT);
  await engine.gives("unfinished", { ...NOTHING, asks: [ASK, { ...ASK, change: "another" }] });
  void proposals.settle(ASK.change, true);
  void proposals.settle(ASK.change, false);
  expect(engine.of("settle").map((one) => one.params)).toEqual([
    { folder: ROOT, change: ASK.change, is_in: true },
  ]);
  await engine.answers("settle", refused(-32004));
  expect(proposals.state.asks[0]).toMatchObject({ doing: false, trouble: { kind: "refused" } });
  void proposals.settle(ASK.change, false);
  await engine.gives("settle", null);
  expect(proposals.state.asks.map((one) => one.change)).toEqual(["another"]);
  void proposals.settle("another", true);
  await engine.answers("settle", refused(-32005, { why: "gone", report: null }));
  expect(proposals.state.asks).toEqual([]);
});

// ------------------------------------------------------------------ with the conversation

class StandInProject extends Store<ProjectState> {
  open(folder: string | null, kind = "project"): void {
    const next = folder && ({ root: folder, kind } as ProjectState["next"]);
    this.become({ ...CLOSED, folder, next: next || null });
  }
}

/** A conversation that is under way, in a paper that is open. */
async function talking() {
  const engine = new StandInEngine();
  const done: Outcome = { kind: "done", exit: 0, line: [], json: null };
  const run = () => ({ ended: Promise.resolve(done), stop: () => {} });
  const keys = new StandInKeys();
  keys.kept.set("MISTRAL_API_KEY https://api.mistral.ai/v1", "invented");
  const assistant = new Assistant(engine, { run, own: run }, new Providers({ run }, keys));
  const project = new StandInProject(CLOSED);
  assistant.follow(project);
  project.open(ROOT);
  await engine.gives("unfinished", NOTHING);
  void assistant.choose("mistral/large");
  await engine.gives("ask", SENDING);
  void assistant.yes();
  await engine.gives("begin", { conversation: "5f0c" });
  assistant.type("Shorten it.");
  void assistant.say();
  engine.of("turn").at(-1)?.tell(proposes(PROPOSAL));
  return { engine, assistant, project, proposals: assistant.proposals };
}

test("what the model proposes is there to be answered once its turn has ended", async () => {
  const { engine, assistant, proposals } = await talking();
  expect(proposals.state.offers).toHaveLength(1);
  expect(proposals.waiting).toEqual([]);
  await engine.gives("turn", ended("steps", { waits: true }));
  expect(proposals.waiting).toHaveLength(1);
  // It stays there while the model goes on.
  void assistant.goOn();
  expect(proposals.waiting).toHaveLength(1);
});

test("a new conversation, and another project, take those of the last one off", async () => {
  const { engine, assistant, project, proposals } = await talking();
  await engine.gives("turn", ended("answered"));
  void assistant.fresh();
  expect(proposals.state.offers).toEqual([]);
  proposals.comes("one", read(PROPOSAL));
  project.open(null);
  expect(proposals.state).toMatchObject({ root: null, offers: [] });
});

test("the engine is asked what it had left as a paper is opened, and each time it is back", async () => {
  const { engine, project, proposals } = await talking();
  expect(engine.of("unfinished")).toHaveLength(1);
  engine.becomes("starting");
  expect(proposals.state.offers.map((one) => one.answer)).toEqual(["over"]);
  engine.becomes("ready");
  expect(engine.of("unfinished")).toHaveLength(2);
  project.open("C:/papers/none", "none");
  expect(engine.of("unfinished")).toHaveLength(2);
});
