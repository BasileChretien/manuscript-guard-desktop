// A model that proposes the rules of a journal: how its answer and what it would be sent are read, that
// nothing is sent before the person's yes to what was shown, and what is known of what has gone.

import { describe, expect, test } from "vitest";
import type { Outcome } from "../../src/engine/client.ts";
import { BY_HAND, Journals, type Of, type RulesOf, standingOf } from "../../src/journal/journal.ts";
import { typedOf } from "../../src/journal/rules.ts";
import { sendingOf } from "../../src/journal/sending.ts";
import { type Proposal, readJournal } from "../../src/journal/told.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ABSTRACT,
  CONFIRMED,
  NO_PROFILE,
  open,
  PRINT,
  refuses,
  says,
  stated,
  told,
  UNREAD,
} from "../support/journal.ts";
import {
  ANSWER,
  FEWER,
  KEY,
  LETTER,
  MODEL,
  NOBODY_KNOWS,
  PAGES_SENDING,
  providersWith,
  reading,
  TABLES,
  TO_OLLAMA,
} from "../support/journal-proposals.ts";

const PROPOSED = open("limits.tables", { state: "proposed", proposals: [TABLES] });
const RULES = [{ ...ABSTRACT, proposals: [FEWER] }, PROPOSED];
const WITH = { readings: [reading()], proposed_manual: [LETTER] };
const ANSWERED = told(RULES, { ...WITH, wrote: [{ what: "reading", path: ANSWER }] });

describe("what the engine says", () => {
  test("of a proposal is read whole, and of the answer it comes from", () => {
    const read = readJournal(ANSWERED);
    expect(read?.rules[1]?.proposals[0]).toMatchObject({
      ...{ value: 4, quote: TABLES.quote, leftOut: [], readings: [ANSWER], times: 1 },
    });
    expect(read?.proposedByHand[0]).toMatchObject({ value: "a letter of one page" });
    expect(read).toMatchObject({
      readings: [{ reader: MODEL, articleType: "Original research", isOld: false, proposals: 2 }],
      kept: ANSWER,
    });
  });

  test("of an answer that it cannot read, or cannot place in time, is read as that", () => {
    const unread = reading({
      ...{ why_unread: "it is no YAML", reader: null, read_on: null, article_type: null },
      ...{ old: null, proposals: 0 },
    });
    expect(readJournal(told(RULES, { readings: [unread] }))?.readings[0]).toMatchObject({
      ...{ whyUnread: "it is no YAML", reader: null, isOld: null },
    });
  });

  const proposing = (more: object) => told([{ ...PROPOSED, proposals: [{ ...TABLES, ...more }] }]);
  test.each([
    ["a proposal with no value", proposing({ value: null })],
    ["a proposal that nothing stands for", proposing({ sha256: null })],
    ["a proposal with no words", proposing({ quote: null })],
    ["a proposal whose places cannot be read", proposing({ places: [{ page: 3 }] })],
    ["a proposal that does not say what it takes out", proposing({ left_out: undefined })],
    ["a proposal of nobody", proposing({ readings: [1] })],
    ["an answer with no count", told(RULES, { readings: [reading({ proposals: null })] })],
    ["an answer that is old in no way", told(RULES, { readings: [reading({ old: "yes" })] })],
    ["an answer with a refusal unsaid", told(RULES, { readings: [reading({ refused: [{}] })] })],
    ["what it wrote, with no name", told(RULES, { wrote: [{ what: "reading" }] })],
  ])("is not read by halves: %s", (_what, json) => {
    expect(readJournal(json)).toBeNull();
  });

  test("of what would be sent is read from its own schema only", () => {
    expect(sendingOf(done(PAGES_SENDING))?.model).toBe(MODEL);
    expect(sendingOf(done({ ...PAGES_SENDING, schema: "manuscript-guard/review-sending/2" }))).toBe(
      null,
    );
  });
});

/** The rules of a paper whose page is open, with a model chosen and what would be sent to it. */
async function opened({ key = true, json = told() as object } = {}) {
  const one = engine();
  const open = project();
  const { keys, providers } = providersWith({ key });
  const rules = new Journals(one.turns, providers).of(ROOT);
  const leave = rules.enter(open);
  await settled();
  await one.ends(says(json));
  const given = () => one.jobs.at(-1)?.job;
  const phase = () => rules.asking.state.phase;
  return { rules, asking: rules.asking, open, leave, keys, providers, ...one, given, phase };
}
async function shown(change: object = {}, how: Parameters<typeof opened>[0] = {}) {
  const page = await opened(how);
  page.asking.choose(MODEL);
  void page.asking.look();
  await page.ends(done({ ...PAGES_SENDING, ...change }));
  await settled();
  return page;
}
async function sent(change: object = {}) {
  const page = await shown(change);
  void page.asking.send();
  return page;
}

describe("what would be sent", () => {
  test("is asked for the type of article that the rules are for, and sends nothing", async () => {
    const { given, phase } = await shown();
    expect(given()).toEqual({
      ...{ command: "journal", folder: ROOT },
      values: {
        ...{ propose: true, json: true, model: MODEL },
        ...{ article_type: "Original research", dry_run: true },
      },
    });
    expect(phase()).toMatchObject({ kind: "shown", sending: { model: MODEL } });
  });

  test("is asked for the type that the person gives, which is kept for its own journal", async () => {
    const page = await opened();
    page.asking.choose(MODEL);
    page.asking.type("  Brief report ");
    void page.asking.look();
    expect(page.given()?.values).toMatchObject({ article_type: "Brief report" });
    await page.ends(done(PAGES_SENDING));
    const other = told([], { profile: { ...told().profile, slug: "another", article_type: null } });
    await page.open.becomes({ changes: 1 });
    await page.ends(says(other));
    expect(page.asking.articleType).toBe("");
  });

  test.each([
    ["no model is chosen", (rules: RulesOf) => rules.asking.type("Letter")],
    [
      "no type is given",
      (rules: RulesOf) => {
        rules.asking.choose(MODEL);
        rules.asking.type(" ");
      },
    ],
  ])("is not asked for while %s", async (_what, does) => {
    const page = await opened();
    does(page.rules);
    void page.asking.look();
    expect(page.jobs).toHaveLength(1);
  });

  test("is not asked for while a rule is being written, nor the other way round", async () => {
    const page = await opened();
    page.rules.named("Ada");
    page.asking.choose(MODEL);
    void page.rules.say("limits.abstract_words", "confirm", false);
    const before = page.jobs.length;
    void page.asking.look();
    expect(page.jobs).toHaveLength(before);
    const other = await opened();
    other.rules.named("Ada");
    other.asking.choose(MODEL);
    void other.asking.look();
    const then = other.jobs.length;
    void other.rules.say("limits.abstract_words", "confirm", false);
    expect(other.jobs).toHaveLength(then);
  });

  test("is taken away by another model or type, also where it comes after them", async () => {
    const page = await shown();
    page.asking.choose("mistral/small");
    expect(page.phase()).toEqual({ kind: "none" });
    void page.asking.look();
    page.asking.type("Letter");
    // The engine does one thing at a time in a paper, so the last is ended first.
    expect(page.jobs.at(-1)?.isStopped).toBe(true);
    expect(page.rules.isHeld).toBe(true);
    await page.ends(done(PAGES_SENDING));
    expect(page.phase()).toEqual({ kind: "none" });
    expect(page.rules.isHeld).toBe(false);
  });

  test("is not said where the engine refuses, which says why", async () => {
    const page = await opened();
    page.asking.choose(MODEL);
    void page.asking.look();
    await page.ends(refuses("article-type", "no stored page says Original research"));
    expect(page.phase()).toMatchObject({
      ...{ kind: "unshown", said: "no stored page says Original research" },
    });
  });

  test("waits for an agent's tool, and says so", async () => {
    const page = await opened();
    page.asking.choose(MODEL);
    void page.asking.look();
    page.jobs.at(-1)?.say({ kind: "waiting", command: "check" } as never);
    expect(page.phase()).toEqual({ kind: "looking", waitsFor: "check" });
  });
});

describe("the yes", () => {
  test("sends what was shown, with the key of that one place, and nothing else", async () => {
    const { given, phase } = await sent();
    expect(given()).toEqual({
      ...{ command: "journal", folder: ROOT, keys: [KEY] },
      values: {
        ...{ propose: true, json: true, model: MODEL, article_type: "Original research" },
        ...{ yes: true, agreed: PAGES_SENDING.fingerprint },
      },
    });
    expect(phase()).toMatchObject({ kind: "sending", isStopping: false });
  });

  test("of a model that takes no key sends none", async () => {
    const page = await shown({ to: TO_OLLAMA }, { key: false });
    void page.asking.send();
    expect(page.given()).not.toHaveProperty("keys");
    expect(page.given()?.values).toMatchObject({ yes: true });
  });

  test.each([
    ["its key is missing", {}, { key: false }],
    ["the engine says that it would stop", { stops: ["the folder is confidential"] }, {}],
    ["the same was answered already", { on_file: ANSWER }, {}],
    ["nothing stands for the request", { fingerprint: null }, {}],
    ["it is of another journal", { journal: "another" }, {}],
  ])("sends nothing where %s", async (_what, change, how) => {
    const page = await shown(change, how);
    const before = page.jobs.length;
    void page.asking.send();
    expect(page.jobs).toHaveLength(before);
    expect(page.phase()).toMatchObject({ kind: "shown" });
  });

  test("sends nothing where the paper names another journal since", async () => {
    const page = await shown();
    await page.open.becomes({ changes: 1 });
    await page.ends(says(told([], { profile: { ...told().profile, slug: "another" } })));
    const before = page.jobs.length;
    void page.asking.send();
    expect(page.jobs).toHaveLength(before);
  });

  test("sends nothing while a rule is being written", async () => {
    const page = await shown();
    page.rules.named("Ada");
    void page.rules.say("limits.abstract_words", "confirm", false);
    const before = page.jobs.length;
    void page.asking.send();
    expect(page.jobs).toHaveLength(before);
    expect(page.phase()).toMatchObject({ kind: "shown" });
  });

  test("is asked for once", async () => {
    const page = await sent();
    const before = page.jobs.length;
    void page.asking.send();
    void page.asking.look();
    expect(page.jobs).toHaveLength(before);
  });

  test("looks for Ollama once more where nobody knows where the model runs", async () => {
    const { keys } = await shown({ to: NOBODY_KNOWS });
    expect(keys.asked).toContain("ollama");
    expect((await shown()).keys.asked).not.toContain("ollama");
  });
});

describe("how it went", () => {
  test("an answer is kept, and what it proposes is on the page", async () => {
    const page = await sent();
    await page.ends(says(ANSWERED));
    expect(page.phase()).toEqual({ kind: "kept" });
    expect(page.rules.state.told?.rules[1]?.proposals).toHaveLength(1);
    expect(standingOf(page.rules.state)).toEqual({
      ...{ kind: "left", confirmed: 0, unconfirmed: 1, proposed: 1, open: 0 },
    });
  });

  test("the same answered by another meanwhile is not said to be sent", async () => {
    const page = await sent();
    await page.ends(says(told(RULES, WITH)));
    expect(page.phase()).toEqual({ kind: "had" });
  });

  test.each([
    ["not-sent", false],
    ["no-answer", true],
    ["unexpected", null],
    ["not-written", null],
    ["a code of a newer engine", null],
  ])("an engine that says %s is believed on whether it was sent", async (code, isSent) => {
    const page = await sent();
    await page.ends(refuses(code, "this is why"));
    expect(page.phase()).toEqual({ kind: "unkept", isSent, says: "this is why" });
  });

  test.each([
    ["it was stopped", { kind: "stopped" }],
    ["the engine ended", { kind: "lost" }],
    ["it said nothing that can be read", done("?", 1)],
  ] as [string, Outcome][])("where %s, the rules are read again", async (_what, outcome) => {
    const page = await sent();
    const before = page.jobs.length;
    await page.ends(outcome, "a word of it");
    expect(page.phase()).toMatchObject({ kind: "not", outcome, said: "a word of it" });
    expect(page.jobs[before]).toMatchObject({ own: true, job: { values: { json: true } } });
    await page.ends(says(ANSWERED));
    expect(page.rules.state.told?.readings).toHaveLength(1);
  });

  test("rules that the engine could not read take the place of none", async () => {
    const page = await sent();
    const error = { code: "project", says: "paper.yaml cannot be read" };
    await page.ends(says({ ...NO_PROFILE, ok: false, error }));
    expect(page.phase()).toMatchObject({ kind: "unkept", isSent: false });
    expect(page.rules.state.told?.profile?.slug).toBe("a-journal");
  });

  test("it goes on while nobody is at the page, and lands on its own paper", async () => {
    const page = await sent();
    page.leave();
    await page.ends(says(ANSWERED));
    expect(page.phase()).toEqual({ kind: "kept" });
    expect(page.rules.state.told?.readings).toHaveLength(1);
  });

  test("it is said to who comes back to it, and not once more after they have left", async () => {
    const page = await sent();
    page.leave();
    await page.ends(refuses("no-answer", "no list"));
    const leave = page.rules.enter(page.open);
    expect(page.phase()).toMatchObject({ kind: "unkept" });
    leave();
    expect(page.phase()).toEqual({ kind: "none" });
    const other = await shown();
    other.leave();
    expect(other.phase()).toMatchObject({ kind: "shown" });
  });

  test("another model chosen meanwhile takes nothing of it away", async () => {
    const page = await sent();
    page.asking.choose("mistral/small");
    expect(page.phase()).toMatchObject({ kind: "sending" });
    await page.ends(says(ANSWERED));
    expect(page.phase()).toEqual({ kind: "kept" });
  });

  test("it is stopped on the person's word, and waits for the engine to say so", async () => {
    const page = await sent();
    page.asking.stop();
    expect(page.jobs.at(-1)?.isStopped).toBe(true);
    expect(page.phase()).toMatchObject({ kind: "sending", isStopping: true });
    const idle = await shown();
    idle.asking.stop();
    expect(idle.jobs.at(-1)?.isStopped).toBe(false);
  });
});

describe("a proposal that a person takes", () => {
  async function taken(of: Of, which: (rules: RulesOf) => Proposal | undefined, now = ANSWERED) {
    const page = await opened({ json: ANSWERED });
    page.rules.named(" Ada Example ");
    const one = which(page.rules);
    if (!one) throw new Error("nothing is proposed");
    const pressed = page.rules.take(of, one);
    const before = page.jobs.length;
    await page.ends(says(now));
    return { ...page, pressed, isAsked: page.jobs.length > before };
  }
  const first = (at: number) => (rules: RulesOf) => rules.state.told?.rules[at]?.proposals[0];

  test("is given by what stands for it, in their name, whatever the rule is now", async () => {
    const page = await taken("limits.abstract_words", first(0));
    expect(page.given()?.values).toEqual({
      ...{ confirm: "limits.abstract_words", as_: "Ada Example", json: true },
      agreed: FEWER.sha256,
    });
    await page.ends(says(told([{ ...CONFIRMED, value: 250 }])));
    await page.pressed;
    expect(page.rules.state.last).toMatchObject({ kind: "written", act: "confirm" });
  });

  test("of the kind that no check reads is given in the model's words", async () => {
    const page = await taken(BY_HAND, ({ state }) => state.told?.proposedByHand[0]);
    expect(page.given()?.values).toEqual({
      ...{ confirm: "manual", as_: "Ada Example", json: true },
      ...{ value: ["a letter of one page"], quote: LETTER.quote },
    });
  });

  const isGone = { ...PROPOSED, state: "open", proposals: [] };
  const takesMore = { ...PROPOSED, proposals: [{ ...TABLES, left_out: ["items_min=3"] }] };
  const isStated = stated("limits.tables", 5, "5 tables", { proposals: [TABLES] });
  test.each([
    ["it is proposed no more", isGone],
    ["it would take something out", takesMore],
    ["the project has such a rule by now", isStated],
  ])("is not written where %s", async (_what, rule) => {
    const page = await taken("limits.tables", first(1), told([ABSTRACT, rule], WITH));
    await page.pressed;
    expect(page.isAsked).toBe(false);
    expect(page.rules.state.last).toMatchObject({ kind: "changed" });
  });

  test("that the page does not show is asked about by nobody", async () => {
    const page = await opened({ json: ANSWERED });
    page.rules.named("Ada");
    const before = page.jobs.length;
    void page.rules.take("limits.tables", {
      ...page.rules.state.told?.rules[1]?.proposals[0],
      sha256: PRINT,
    } as Proposal);
    expect(page.jobs).toHaveLength(before);
  });

  test("another proposal of the same rule is no reason not to write it", async () => {
    const more = { ...PROPOSED, proposals: [TABLES, { ...TABLES, value: 6, sha256: PRINT }] };
    const page = await taken("limits.tables", first(1), told([RULES[0] as object, more], WITH));
    expect(page.isAsked).toBe(true);
  });

  test("is filled in as it stands where they change it first, with what it takes out emptied", () => {
    expect(typedOf("limits.tables", 4)).toEqual({ value: "4" });
    expect(typedOf("structure.required_sections", ["Aims", "Methods"])).toEqual({
      value: "Aims\nMethods",
    });
    expect(typedOf("boxes.highlights", { items_max: 5 })).toMatchObject({
      ...{ items_max: "5", items_min: "" },
    });
  });
});

test("a file of rules that cannot be read is no reason to believe that nothing was kept", async () => {
  const page = await sent();
  await page.ends(says(UNREAD));
  expect(page.phase()).toMatchObject({ kind: "unkept", isSent: false });
  expect(standingOf(page.rules.state)).toEqual({ kind: "unread" });
});
