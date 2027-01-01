// Who reads a round: what is asked of the engine, one change at a time and on the digest of what was
// shown, and what stays of what the person typed.

import { describe, expect, test, vi } from "vitest";
import { Panel } from "../../src/panel/panel.ts";
import { isModel, isOther, newName, wordsOf } from "../../src/panel/who.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { done, engine, FOLDER, settled } from "../support/panel-answers.ts";
import { panelParts } from "../support/panel-parts.ts";
import { digest } from "../support/panel-rounds.ts";
import { OUTSIDER, PANEL, STARTER, STATISTICS, UNWRITTEN } from "../support/panel-who.ts";

const WORDS = { role: "Lecteur", remit: " What is missing. ", why: "" };

function page() {
  const stand = engine();
  const turns = new Turns(stand);
  const panel = new Panel(turns, new Providers(turns, new StandInKeys()), panelParts());
  return { ...stand, panel, who: panel.who };
}
/** One that has said who reads. */
async function shown(told: object = PANEL) {
  const one = page();
  const looks = one.who.look(FOLDER);
  await one.ends(done(told));
  await looks;
  return one;
}
const values = ({ jobs }: Pick<ReturnType<typeof engine>, "jobs">) => jobs.map((one) => one.values);

describe("what is asked", () => {
  test("a round that is written is shown as it is, and nothing else is asked", async () => {
    const one = await shown();
    expect(values(one)).toEqual([{ panel: true, json: true }]);
    expect(one.who.state).toMatchObject({ told: PANEL, failed: null, doing: null });
  });

  test("one that is not written begins with the reviewers of the round before", async () => {
    const one = page();
    const looks = one.who.look(FOLDER);
    await one.ends(done(STARTER));
    await one.ends(done(UNWRITTEN));
    await looks;
    expect(values(one)).toEqual([
      { panel: true, json: true },
      { panel: true, json: true, from_: "before" },
    ]);
    expect(one.who.state.told).toEqual(UNWRITTEN);
  });

  test("with no round before it, or where the person wants them, it begins with the engine's own", async () => {
    const first = await shown({ ...STARTER, round: 1, starts: ["starter"] });
    expect(first.jobs).toHaveLength(1);
    const one = page();
    const looks = one.who.look(FOLDER, "starter");
    await one.ends(done(STARTER));
    await looks;
    expect(one.jobs).toHaveLength(1);
    expect(one.who.state.told).toEqual(STARTER);
  });

  test.each([
    ["words that are no document", done(null)],
    ["another document", done({ ...PANEL, schema: "manuscript-guard/review-panel/2" })],
    ["a refusal", done(null, 2)],
    ["nothing, as it stopped", { kind: "lost" } as const],
  ])("of %s it is said that it is not known who reads", async (_, outcome) => {
    const one = page();
    const looks = one.who.look(FOLDER);
    await one.ends(outcome, "It cannot be read.");
    await looks;
    expect(one.who.state).toMatchObject({
      ...{ told: null, doing: null },
      failed: { outcome, said: "It cannot be read." },
    });
  });

  test("what was read of another paper goes, and of this one stays while it is read again", async () => {
    const one = await shown();
    const again = one.who.look("c:\\papers\\論文");
    expect(one.who.state.told).toEqual(PANEL);
    await one.ends(done(null, 2));
    await again;
    expect(one.who.state).toMatchObject({ told: PANEL, failed: { outcome: { exit: 2 } } });
    void one.who.look("C:/papers/other");
    expect(one.who.state.told).toBeNull();
  });
});

describe("a change", () => {
  test.each([
    ["adds one", { kind: "add", words: WORDS }, { reviewer: "lecteur", role: "Lecteur" }],
    [
      "takes one out",
      { kind: "out", reviewer: OUTSIDER },
      { reviewer: "reviewer-2", remove: true },
    ],
    [
      "names who reads",
      { kind: "readers", reviewer: OUTSIDER, readers: ["Ada", "lab/a-model"] },
      { reviewer: "reviewer-2", read_by: ["Ada", "lab/a-model"] },
    ],
    [
      "names nobody",
      { kind: "readers", reviewer: STATISTICS, readers: [] },
      { reviewer: "statistics", read_by: [""] },
    ],
  ] as const)("that %s is one command on what was shown", async (_, change, asked) => {
    const one = await shown();
    const changes = one.who.change(change);
    const remit = change.kind === "add" ? { remit: "What is missing." } : {};
    const on = { round: 2, panel_digest: digest("a") };
    await one.ends(done({ ...PANEL, digest: digest("b"), reviewers: [OUTSIDER] }));
    expect(await changes).toBe(true);
    expect(values(one).at(-1)).toEqual({ panel: true, json: true, ...on, ...asked, ...remit });
    // What it printed is what is shown, and is what the next is made on.
    expect(one.who.state).toMatchObject({
      told: { digest: digest("b"), reviewers: [OUTSIDER] },
      last: { kind: change.kind, how: { kind: "written" } },
    });
  });

  test("of the words sends those that are others, and an empty one takes a word out", async () => {
    const one = await shown();
    const words = { ...wordsOf(STATISTICS), remit: "The tests.", why: " " };
    void one.who.change({ kind: "words", reviewer: STATISTICS, words });
    await settled();
    expect(values(one).at(-1)).toEqual({
      ...{ panel: true, json: true, round: 2, panel_digest: digest("a") },
      ...{ reviewer: "statistics", remit: "The tests.", why: "" },
    });
  });

  test("of a round that is not written says what it begins with, and that there was no file", async () => {
    const one = await shown(UNWRITTEN);
    void one.who.change({ kind: "start" });
    await settled();
    expect(values(one).at(-1)).toEqual({
      ...{ panel: true, json: true, round: 2, panel_digest: "none", from_: "before", start: true },
    });
  });

  test("that is refused leaves what was typed, and shows who reads by now", async () => {
    const one = await shown();
    one.who.type(FOLDER, "reviewer-2", WORDS);
    const changes = one.who.change({ kind: "words", reviewer: OUTSIDER, words: WORDS });
    await one.ends(done(null, 2), "panel-2.yaml has changed since it was read");
    await one.ends(done({ ...PANEL, digest: digest("c") }));
    expect(await changes).toBe(false);
    expect(one.who.of(FOLDER, "reviewer-2")).toEqual(WORDS);
    expect(one.who.state).toMatchObject({
      ...{ told: { digest: digest("c") }, doing: null },
      last: {
        about: "reviewer-2",
        how: { why: "engine", said: expect.stringContaining("changed") },
      },
    });
  });

  test("whose end is not known is not said to be refused, and a stopped engine is asked nothing", async () => {
    const one = await shown();
    const changes = one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.ends({ kind: "lost" });
    expect(await changes).toBe(false);
    expect(one.jobs).toHaveLength(2);
    expect(one.who.state.last?.how).toMatchObject({ why: "not-known" });
    expect(one.who.state.doing).toBeNull();
  });

  test("gives a new reviewer no name that words are typed for", async () => {
    const one = await shown();
    one.who.type(FOLDER, "reviewer-2", WORDS);
    // Those of another paper have their own names.
    one.who.type("C:/papers/other", "reviewer-3", WORDS);
    const out = one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.ends(done({ ...PANEL, reviewers: [STATISTICS] }));
    await out;
    const adds = one.who.change({ kind: "add", words: { ...WORDS, role: "疫学者" } });
    await settled();
    const name = values(one).at(-1)?.reviewer;
    await one.ends(done(PANEL));
    await adds;
    expect(name).toBe("reviewer-3");
  });

  test("that is written lets what was typed for it go, and no other", async () => {
    const one = await shown();
    one.who.type(FOLDER, null, WORDS);
    one.who.type(FOLDER, "statistics", WORDS);
    const changes = one.who.change({ kind: "add", words: WORDS });
    await one.ends(done(PANEL));
    await changes;
    expect(one.who.of(FOLDER, null)).toBeNull();
    expect(one.who.of(FOLDER, "statistics")).toEqual(WORDS);
    const other = one.who.change({ kind: "readers", reviewer: STATISTICS, readers: ["Ada"] });
    await one.ends(done(PANEL));
    await other;
    expect(one.who.of(FOLDER, "statistics")).toEqual(WORDS);
  });

  test.each<[string, string | null]>([
    ["a reviewer", "statistics"],
    ["a new one", null],
  ])("that is written leaves what was typed for %s since the press", async (_, about) => {
    const one = await shown();
    const words = { ...wordsOf(STATISTICS), remit: "The tests." };
    const change = about
      ? ({ kind: "words", reviewer: STATISTICS, words } as const)
      : ({ kind: "add", words } as const);
    const more = { ...words, remit: "The tests. And the models." };
    one.who.type(FOLDER, about, words);
    const changes = one.who.change(change);
    await settled();
    one.who.type(FOLDER, about, more);
    await one.ends(done({ ...PANEL, digest: digest("b") }));
    expect(await changes).toBe(true);
    expect(one.who.of(FOLDER, about)).toEqual(more);
    // What was typed and is the same again is what was sent.
    const next = one.who.change({ ...change, words: more });
    await settled();
    one.who.type(FOLDER, about, { ...more, role: "Nobody" });
    one.who.type(FOLDER, about, { ...more, role: `${more.role} ` });
    await one.ends(done(PANEL));
    await next;
    expect(one.who.of(FOLDER, about)).toBeNull();
  });

  test("waits for none: while the engine does something for the page, nothing is asked", async () => {
    const one = await shown();
    void one.panel.wrote.look(FOLDER);
    await settled();
    const count = one.jobs.length;
    expect(await one.who.change({ kind: "start" })).toBe(false);
    expect(one.jobs).toHaveLength(count);
  });

  test("takes what would be sent off the page: others read now", async () => {
    const one = await shown();
    const chosen = vi.spyOn(one.panel, "choose");
    const refused = one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.ends(done(null, 2));
    await one.ends(done(PANEL));
    await refused;
    expect(chosen).not.toHaveBeenCalled();
    const changes = one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.ends(done(PANEL));
    await changes;
    expect(chosen).toHaveBeenCalledTimes(1);
    // It can have been written as the engine stopped.
    const late = one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.ends({ kind: "lost" });
    await late;
    expect(chosen).toHaveBeenCalledTimes(2);
  });
});

describe("what somebody else said of a reviewer meanwhile", () => {
  const THEIRS = { ...STATISTICS, role: "Biostatistician", why: "A co-author's new reason." };
  const CHANGED = { ...PANEL, digest: digest("b"), reviewers: [THEIRS, OUTSIDER] };
  /** The person has changed what this reviewer looks at, and only touched the field of the reason. */
  const TYPED = { ...wordsOf(STATISTICS), remit: "The tests.", why: `${STATISTICS.why} ` };
  const typing = async () => {
    const one = await shown();
    one.who.type(FOLDER, "statistics", wordsOf(STATISTICS));
    one.who.type(FOLDER, "statistics", TYPED);
    return one;
  };
  /** What is asked as the person presses, with what the page shows by then. */
  const pressed = async (one: Awaited<ReturnType<typeof shown>>) => {
    const words = one.who.of(FOLDER, "statistics");
    const reviewer = one.who.state.told?.reviewers[0];
    if (!words || !reviewer) throw new Error("nothing is typed");
    void one.who.change({ kind: "words", reviewer, words });
    await settled();
    return values(one).at(-1);
  };
  const MINE = {
    ...{ panel: true, json: true, round: 2, panel_digest: digest("b") },
    ...{ reviewer: "statistics", remit: "The tests." },
  };

  test("is not put back after the engine refused", async () => {
    const one = await typing();
    const changes = one.who.change({ kind: "words", reviewer: STATISTICS, words: TYPED });
    await one.ends(done(null, 2));
    await one.ends(done(CHANGED));
    expect(await changes).toBe(false);
    expect(one.who.of(FOLDER, "statistics")).toEqual({ ...wordsOf(THEIRS), remit: "The tests." });
    expect(await pressed(one)).toEqual(MINE);
  });

  test("is not put back after who reads was asked again", async () => {
    const one = await typing();
    const looks = one.who.look(FOLDER);
    await one.ends(done(CHANGED));
    await looks;
    expect(await pressed(one)).toEqual(MINE);
  });

  test("is not put back where they said something else once more", async () => {
    const one = await typing();
    for (const why of ["One reason.", THEIRS.why]) {
      const looks = one.who.look(FOLDER);
      await one.ends(done({ ...CHANGED, reviewers: [{ ...THEIRS, why }, OUTSIDER] }));
      await looks;
    }
    expect(await pressed(one)).toEqual(MINE);
  });

  test("is not put back where the person named a reader first", async () => {
    const one = await typing();
    const names = one.who.change({ kind: "readers", reviewer: STATISTICS, readers: ["Ada"] });
    await one.ends(done(PANEL));
    await names;
    const looks = one.who.look(FOLDER);
    await one.ends(done(CHANGED));
    await looks;
    expect(await pressed(one)).toEqual(MINE);
  });

  test("is not put back where the person was at another paper", async () => {
    const one = await typing();
    for (const [folder, told] of [
      ["C:/papers/other", PANEL],
      [FOLDER, CHANGED],
    ] as const) {
      const looks = one.who.look(folder);
      await one.ends(done(told));
      await looks;
    }
    expect(await pressed(one)).toEqual(MINE);
  });

  test("has nothing to do with what is typed for another paper", async () => {
    const one = await typing();
    const other = { ...wordsOf(STATISTICS), remit: "Of the other." };
    // While this one is shown, and while the other is.
    one.who.type("C:/papers/other", "statistics", other);
    const first = one.who.look("C:/papers/other");
    await one.ends(done(CHANGED));
    await first;
    expect(one.who.of("C:/papers/other", "statistics")).toEqual(other);
    const more = { ...wordsOf(THEIRS), remit: "More." };
    one.who.type("C:/papers/other", "statistics", more);
    const looks = one.who.look(FOLDER);
    await one.ends(done(PANEL));
    await looks;
    expect(one.who.of("C:/papers/other", "statistics")).toEqual(more);
  });

  test("leaves what the person put back themselves since they pressed", async () => {
    const one = await typing();
    const changes = one.who.change({ kind: "words", reviewer: STATISTICS, words: TYPED });
    await settled();
    one.who.type(FOLDER, "statistics", wordsOf(STATISTICS));
    const written = { ...PANEL, reviewers: [{ ...STATISTICS, remit: "The tests." }, OUTSIDER] };
    await one.ends(done(written));
    await changes;
    const looks = one.who.look(FOLDER);
    await one.ends(done(written));
    await looks;
    expect(one.who.of(FOLDER, "statistics")).toEqual(wordsOf(STATISTICS));
  });

  test("leaves what the person said of the same, and what they typed of one who is gone", async () => {
    const one = await typing();
    one.who.type(FOLDER, "reviewer-2", WORDS);
    const theirs = { ...STATISTICS, remit: "Their own." };
    const looks = one.who.look(FOLDER);
    await one.ends(done({ ...CHANGED, reviewers: [theirs] }));
    await looks;
    expect(one.who.of(FOLDER, "statistics")?.remit).toBe("The tests.");
    expect(one.who.of(FOLDER, "reviewer-2")).toEqual(WORDS);
  });
});

test("what is typed is of one reviewer in one paper", async () => {
  const { who } = page();
  who.type(FOLDER, null, WORDS);
  who.type(FOLDER, null, { ...WORDS, why: "More." });
  who.type("C:/papers/other", null, WORDS);
  expect(who.state.typed).toHaveLength(2);
  expect(who.of("c:\\papers\\論文", null)?.why).toBe("More.");
  expect(who.of(FOLDER, "statistics")).toBeNull();
  who.drop(FOLDER, null);
  expect(who.of(FOLDER, null)).toBeNull();
  expect(who.of("C:/papers/other", null)).toEqual(WORDS);
});

test("words are others only where more than the space around them is", () => {
  expect(isOther(wordsOf(OUTSIDER), OUTSIDER)).toBe(false);
  expect(isOther({ ...wordsOf(OUTSIDER), remit: " What is not explained.\n" }, OUTSIDER)).toBe(
    false,
  );
  expect(isOther({ ...wordsOf(OUTSIDER), why: "It is new." }, OUTSIDER)).toBe(true);
  expect(isOther({ role: " ", remit: "", why: "" }, null)).toBe(false);
  expect(isOther({ role: "", remit: "One", why: "" }, null)).toBe(true);
});

test.each([
  ["Statistician", [], "statistician"],
  ["Épidémiologiste de terrain", [], "epidemiologiste-de-terrain"],
  ["2nd reader (R&D)", [], "nd-reader-r-d"],
  ["統計家", [], "reviewer-2"],
  ["", ["reviewer-2", "reviewer-3"], "reviewer-4"],
  ["Statistics", ["statistics"], "statistics-2"],
  [`${"a".repeat(39)} b`, [], "a".repeat(39)],
])("a reviewer called %j is filed under a name that the engine takes", (role, taken, name) => {
  expect(newName(role, new Set(taken))).toBe(name);
  expect(name).toMatch(/^[a-z][a-z0-9-]*$/);
});

test("a model is told from a person by the engine's own way of naming one", () => {
  expect(isModel("lab/a-model")).toBe(true);
  expect(isModel("Li Wei (李伟)")).toBe(false);
});
