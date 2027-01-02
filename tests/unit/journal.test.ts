// The rules of a journal: how what the engine says of them is read, what is given for what is filled in,
// and that a word is written once, of what the page showed, and never of something else.

import { describe, expect, test } from "vitest";
import { canSay } from "../../src/journal/command.ts";
import {
  type Act,
  draftOf,
  Journals,
  type Of,
  type RulesOf,
  standingOf,
} from "../../src/journal/journal.ts";
import { emptiedIn, fieldsOf, headingOf, valuesOf } from "../../src/journal/rules.ts";
import { readJournal } from "../../src/journal/told.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ABSTRACT,
  CONFIRMED,
  ENGLISH,
  FIGURES,
  JOURNAL_COMMAND,
  NO_FIGURES,
  NO_JOURNAL,
  NO_PROFILE,
  open,
  PRINT,
  RULES,
  refuses,
  SAVED,
  says,
  stated,
  told,
  UNREAD,
  word,
} from "../support/journal.ts";
import { providersWith } from "../support/journal-proposals.ts";

describe("what the engine says", () => {
  test("is read, each rule with its words, where they are, and who said what of it", () => {
    const read = readJournal(told());
    expect(read).toMatchObject({
      target: "a-journal",
      proposedByHand: [],
      readings: [],
      kept: null,
      error: null,
    });
    expect(read?.pages[0]).toMatchObject({ url: SAVED.source_url, isAsRecorded: true });
    expect(read?.rules[0]).toMatchObject({
      ...{ rule: "limits.abstract_words", state: "unconfirmed", value: 300, times: 1 },
      ...{ person: null, proposals: [] },
    });
    expect(read?.rules[2]?.person).toMatchObject({ by: "Blaise Sample", stands: true });
    expect(read?.byHand[0]?.rule).toBe("cover letter");
  });

  const rule = (more: object) => told([{ ...ABSTRACT, ...more }]);
  test.each([
    ["nothing", null],
    ["no list of rules", told(RULES, { rules: undefined })],
    ["a rule in a state the app does not know", rule({ state: "withdrawn" })],
    ["a rule that is asked about and has no state", rule({ state: null })],
    ["a rule with no value, which is not one that has none", rule({ value: undefined })],
    [
      "a word of a kind the app does not know",
      rule({ person: { ...word("none"), says: "maybe" } }),
    ],
    ["a word with no name", rule({ person: { ...word("none"), by: "" } })],
    ["a place with no words", rule({ places: [{ page: "a", line: 1, before: "", after: "" }] })],
    ["a page of a kind the app does not know", told(RULES, { pages: [{ ...SAVED, kind: "x" }] })],
    ["that it did it, with why it did not", told(RULES, { error: { code: "rule", says: "no" } })],
  ])("is read whole or not at all: %s", (_what, json) => {
    expect(readJournal(json)).toBeNull();
  });
});

describe("where the line stands", () => {
  const stands = async (json: object) => {
    const { rules, ends } = await opened(null);
    await ends(says(json));
    return standingOf(rules.state);
  };
  test.each([
    ["no journal is named", NO_JOURNAL, { kind: "no-journal" }],
    ["there are no rules of the one that is", NO_PROFILE, { kind: "no-profile" }],
    ["its file cannot be read", UNREAD, { kind: "unread" }],
    ["it holds no rule", told(FIGURES), { kind: "empty", proposed: 0, open: 2 }],
    [
      "one is not confirmed",
      told(),
      { kind: "left", confirmed: 1, unconfirmed: 1, proposed: 0, open: 3 },
    ],
    [
      "each is",
      told([CONFIRMED, ENGLISH]),
      { kind: "done", confirmed: 2, unconfirmed: 0, proposed: 0, open: 0 },
    ],
  ])("%s", async (_what, json, stand) => {
    expect(await stands(json)).toEqual(stand);
  });

  test("a look that failed says nothing of the journal, whatever was read before", async () => {
    const { rules, ends, open } = await opened();
    await open.becomes({ changes: 1 });
    await ends({ kind: "late" });
    expect(standingOf(rules.state)).toEqual({ kind: "unknown" });
    expect(rules.state.told?.rules).toHaveLength(5);
  });

  test("a project that cannot be read is not a paper without a journal", async () => {
    const error = { code: "project", says: "paper.yaml cannot be parsed" };
    expect(await stands({ ...NO_JOURNAL, ok: false, error })).toEqual({ kind: "unknown" });
  });

  test("what was read at a visit before is not said as of now", async () => {
    const { rules, leave, open, ends } = await opened();
    leave();
    rules.enter(open);
    expect(standingOf(rules.state)).toEqual({ kind: "reading" });
    await settled();
    await ends(says(told([CONFIRMED])));
    expect(standingOf(rules.state)).toMatchObject({ kind: "done" });
  });
});

describe("what is filled in", () => {
  test.each([
    ["one value", "limits.tables", null, { value: " 4 " }, ["4"]],
    ["a list", "reporting_guidelines", null, { value: "STROBE\n\nRECORD" }, ["STROBE", "RECORD"]],
    ["yes", "graphical_abstract.required", false, { value: "yes" }, ["yes"]],
    ["what is there", "graphical_abstract.required", false, { value: "no" }, []],
    ["what is there, with a line more", "figures.formats", ["tiff"], { value: "tiff\n" }, []],
    ["a statement", "required_statements.ethics", null, { statement: "Ethics" }, ["Ethics"]],
    [
      ...["a style, of which one part changed", "references"],
      ...[{ style_name: "Vancouver", numbered: true }, { numbered: "not-numbered" }],
      ["Vancouver", "not-numbered"],
    ],
    [
      ...["a box, of which one part changed", "boxes.highlights"],
      ...[{ heading: "^highlights$", items_max: 5 }, { items_max: "4" }, ["items_max=4"]],
    ],
    [
      ...["a box, of which one part is emptied", "boxes.highlights"],
      ...[{ items_min: 3, items_max: 5 }, { items_min: "" }, ["items_min="]],
    ],
    [
      ...["the headings of a box", "boxes.key-points", null],
      ...[{ headings: "Question\nFindings" }, ["headings=Question", "headings=Findings"]],
    ],
    ["a value that was emptied", "limits.tables", 4, { value: "" }, [""]],
  ] as [
    string,
    Parameters<typeof valuesOf>[0],
    unknown,
    Parameters<typeof valuesOf>[2],
    string[],
  ][])("%s", (_what, rule, now, typed, values) => {
    expect(valuesOf(rule, now, typed)).toEqual(values);
  });

  test("the engine would keep what is emptied of a style, so that is no value to give", () => {
    const now = { style_name: "Vancouver", numbered: true };
    expect(emptiedIn("references", now, { style_name: "" })).toBe("style_name");
    expect(emptiedIn("references", now, { style_name: "APA" })).toBeNull();
    expect(emptiedIn("limits.tables", 4, { value: "" })).toBeNull();
  });

  test("a heading is shown as the page writes it, and a pattern that is more than one as it is", () => {
    expect(headingOf("^key points$")).toBe("key points");
    expect(headingOf("^(key|main) points$")).toBe("^(key|main) points$");
    expect(fieldsOf("boxes.highlights", { heading: "^highlights$", required: true })).toMatchObject(
      [
        { name: "heading", now: "highlights" },
        { name: "required", now: "yes" },
        ...Array(7).fill({ now: "" }),
      ],
    );
  });
});

/** The rules of a paper whose page is open, once the engine said them. */
async function opened(json: object | null = told()) {
  const one = engine();
  const open = project();
  const rules = new Journals(one.turns, providersWith().providers).of(ROOT);
  const leave = rules.enter(open);
  await settled();
  if (json) await one.ends(says(json));
  const given = () => one.jobs.at(-1)?.job.values;
  return { rules, open, leave, ...one, given };
}

describe("what a person says", () => {
  /** The page, with somebody at it who says this, once it was read again. */
  async function said(
    of: Of,
    act: Act,
    { filled = (_: RulesOf) => {}, shown = told(), now = shown }: Saying = {},
  ) {
    const page = await opened(shown);
    page.rules.named("Ada Example");
    filled(page.rules);
    const pressed = page.rules.say(of, act, draftOf(page.rules.state, of) !== null);
    const before = page.jobs.length;
    await page.ends(says(now));
    return { ...page, pressed, isAsked: page.jobs.length > before };
  }
  interface Saying {
    filled?: (rules: RulesOf) => void;
    shown?: object;
    now?: object;
  }

  test("a rule as it is, held to what the page showed", async () => {
    const { given, ends, rules, pressed } = await said("limits.abstract_words", "confirm");
    expect(given()).toEqual({
      ...{ confirm: "limits.abstract_words", as_: "Ada Example", agreed: PRINT, json: true },
    });
    await ends(says(told([CONFIRMED])));
    await pressed;
    expect(rules.state.last).toEqual({
      ...{ of: "limits.abstract_words", act: "confirm", kind: "written" },
    });
    expect(standingOf(rules.state)).toMatchObject({ kind: "done" });
  });

  test("a rule as it is, whatever is being filled in of it", async () => {
    const page = await opened();
    page.rules.named("Ada");
    page.rules.fill("limits.abstract_words", { typed: { value: "250" } });
    void page.rules.say("limits.abstract_words", "confirm", false);
    await page.ends(says(told()));
    expect(page.given()).not.toHaveProperty("value");
  });

  test("a rule as the person filled it in", async () => {
    const { given } = await said("limits.abstract_words", "confirm", {
      filled: (rules) =>
        rules.fill("limits.abstract_words", {
          typed: { value: "250" },
          quote: " At most 250 words ",
        }),
    });
    expect(given()).toMatchObject({ value: ["250"], quote: "At most 250 words", agreed: PRINT });
  });

  test("a rule that the project does not have, which has no mark to hold it to", async () => {
    const { given } = await said("limits.tables", "confirm", {
      filled: (rules) =>
        rules.fill("limits.tables", { typed: { value: "4" }, quote: "no more than 4 tables" }),
    });
    expect(given()).toEqual({
      ...{ confirm: "limits.tables", as_: "Ada Example", value: ["4"] },
      ...{ quote: "no more than 4 tables", json: true },
    });
  });

  test("that the pages have none, with or without words that say so", async () => {
    const plain = await said("limits.abstract_words", "none");
    expect(plain.given()).toEqual({
      ...{ no_rule: "limits.abstract_words", as_: "Ada Example", json: true },
    });
    const silent = "There is no limit to the abstract.";
    const quoted = await said("figures", "none", {
      filled: (rules) => rules.fill("figures", { act: "none", silent }),
    });
    expect(quoted.given()).toMatchObject({ no_rule: "figures", quote: silent });
  });

  test("that it is to be asked about again, which is in nobody's name", async () => {
    const shown = told(NO_FIGURES);
    expect((await said("figures", "open", { shown })).given()).toEqual({
      ...{ take_out: "figures", json: true },
    });
  });

  test.each([
    ["the value", "limits.abstract_words", [{ ...ABSTRACT, value: 200, sha256: "c".repeat(64) }]],
    ["somebody's word of it", "limits.abstract_words", [CONFIRMED]],
    [
      "a rule that there was none of",
      "limits.tables",
      [stated("limits.tables", 4, "4 tables at most")],
    ],
    ["a rule of the part", "figures", [stated("figures.formats", ["tiff"], "Send them as TIFF.")]],
    ["the rule, which is gone", "limits.abstract_words", []],
  ] as [string, Of, object[]][])(
    "nothing is written where it is no longer what was shown: %s",
    async (_what, of, rules) => {
      const all = RULES.map((one) =>
        rules.find((each) => "rule" in each && each.rule === one.rule),
      );
      const now = told(rules.length > 0 ? RULES.map((one, at) => all[at] ?? one) : RULES.slice(1));
      const page = await said(of, "none", { now });
      await page.pressed;
      expect(page.isAsked).toBe(false);
      expect(page.rules.state.last).toMatchObject({ kind: "changed" });
      expect(page.rules.state.told?.rules).toEqual(readJournal(now)?.rules);
    },
  );

  test("nothing is written of a page that was saved again since, or of another journal", async () => {
    const saved = told(RULES, { pages: [{ ...SAVED, sha256: "d".repeat(64) }] });
    const other = told(RULES, {
      target_journal: "another",
      profile: { ...told().profile, slug: "another" },
    });
    for (const now of [saved, other, NO_JOURNAL]) {
      const page = await said("limits.abstract_words", "confirm", { now });
      await page.pressed;
      expect(page.isAsked).toBe(false);
      expect(page.rules.state.last).toMatchObject({ kind: "changed" });
    }
  });

  test("nothing is written where what is there cannot be read first", async () => {
    const page = await opened();
    page.rules.named("Ada");
    const pressed = page.rules.say("limits.abstract_words", "confirm", false);
    const { length } = page.jobs;
    await page.ends({ kind: "busy", command: "build", isElsewhere: false });
    await pressed;
    expect(page.jobs).toHaveLength(length);
    expect(page.rules.state).toMatchObject({ last: { kind: "unread" }, doing: null });
  });

  test("what the engine refuses is said, and what was typed stays", async () => {
    const filled = (rules: RulesOf) =>
      rules.fill("limits.tables", { typed: { value: "5" }, quote: "no more than four tables" });
    const { rules, ends, pressed } = await said("limits.tables", "confirm", { filled });
    await ends(refuses("quote", "the words do not say 5"));
    await pressed;
    expect(rules.state.last).toMatchObject({ kind: "refused", says: "the words do not say 5" });
    expect(draftOf(rules.state, "limits.tables")?.typed).toEqual({ value: "5" });
  });

  test("what was typed goes once it is written, and not what was typed since the press", async () => {
    const filled = (rules: RulesOf) => rules.fill("limits.tables", { typed: { value: "4" } });
    const plain = await said("limits.tables", "confirm", { filled });
    await plain.ends(says(told()));
    await plain.pressed;
    expect(draftOf(plain.rules.state, "limits.tables")).toBeNull();

    const typing = await said("limits.tables", "confirm", { filled });
    typing.rules.fill("limits.tables", { typed: { value: "45" } });
    await typing.ends(says(told()));
    await typing.pressed;
    expect(draftOf(typing.rules.state, "limits.tables")?.typed).toEqual({ value: "45" });
  });

  test("with no answer, what is there is read before anything is said of it", async () => {
    const { rules, ends, pressed } = await said("limits.abstract_words", "confirm");
    await ends({ kind: "late" });
    expect(rules.state).toMatchObject({ doing: "answered", last: null });
    await ends(says(told([CONFIRMED])));
    await pressed;
    expect(rules.state.last).toMatchObject({ kind: "no-answer" });
    expect(rules.state.told?.rules[0]?.state).toBe("confirmed");
  });

  test("an answer that cannot be read is no yes", async () => {
    const { rules, ends, pressed } = await said("limits.abstract_words", "confirm");
    await ends(done({ ok: true }), "a traceback");
    await ends(says(told()));
    await pressed;
    expect(rules.state.last).toMatchObject({ kind: "not", said: "a traceback" });
  });

  test("one at a time", async () => {
    const page = await opened();
    page.rules.named("Ada");
    void page.rules.say("limits.abstract_words", "confirm", false);
    const { length } = page.jobs;
    void page.rules.say("limits.tables", "none", false);
    expect(page.jobs).toHaveLength(length);
  });
});

describe("the page of a paper", () => {
  test("whoever comes to it says who they are, and finds what was typed", async () => {
    const { rules, leave, open } = await opened();
    rules.named("Ada Example");
    rules.fill("limits.tables", { typed: { value: "4" } });
    leave();
    rules.enter(open);
    expect(rules.state.who).toBe("");
    expect(draftOf(rules.state, "limits.tables")?.typed).toEqual({ value: "4" });
  });

  test("what was typed of one journal's rule is not put in another's", async () => {
    const { rules, open, ends } = await opened();
    rules.fill("limits.tables", { typed: { value: "4" } });
    await open.becomes({ changes: 1 });
    await ends(says(told(RULES, { profile: { ...told().profile, slug: "another" } })));
    expect(draftOf(rules.state, "limits.tables")).toBeNull();
  });

  test("how the last went is said until what it was of changes, or is looked at again", async () => {
    const { rules, open, ends } = await opened();
    rules.named("Ada");
    const pressed = rules.say("limits.abstract_words", "confirm", false);
    await ends(says(told()));
    await ends(says(told([CONFIRMED, ...RULES.slice(1)])));
    await pressed;
    // The app reads it again, since the file of rules was written.
    await open.becomes({ changes: 1 });
    await ends(says(told([CONFIRMED, ...RULES.slice(1)])));
    expect(rules.state.last).toMatchObject({ kind: "written" });
    await open.becomes({ changes: 2 });
    await ends(says(told()));
    expect(rules.state.last).toBeNull();
  });

  test("each paper has its own, by its folder however it is written", () => {
    const all = new Journals(engine().turns, providersWith().providers);
    expect(all.of("C:\\papers\\one")).toBe(all.of("c:/papers/one/"));
    expect(all.of("C:\\papers\\two")).not.toBe(all.of("C:\\papers\\one"));
  });
});

test("an engine that lacks one of the arguments cannot be told", () => {
  expect(canSay({ commands: [JOURNAL_COMMAND] })).toBe(true);
  expect(canSay({ commands: [] })).toBe(false);
  const { agreed: _, ...others } = JOURNAL_COMMAND.arguments.properties ?? {};
  const older = {
    ...JOURNAL_COMMAND,
    arguments: { ...JOURNAL_COMMAND.arguments, properties: others },
  };
  expect(canSay({ commands: [older] })).toBe(false);
});

test("a rule nobody looked for is one that the project does not have", () => {
  expect(readJournal(told([open("limits.tables")]))?.rules[0]).toMatchObject({
    ...{ state: "open", value: null, sha256: null },
  });
});
