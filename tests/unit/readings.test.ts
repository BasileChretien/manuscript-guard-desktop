// A person's reading of the paper: what they are shown, what is kept of what they find, and that nothing
// is filed but what they said yes to.

import { describe, expect, test, vi } from "vitest";
import { missingOf } from "../../src/panel/readings.ts";
import type { Raised, Reading as Recorded, Told } from "../../src/panel/told.ts";
import { StandInStore } from "../support/letters.ts";
import { done, FOLDER, settled } from "../support/panel-answers.ts";
import { AGED, COUNTED, DIGEST, personPage, WHICH } from "../support/panel-readings.ts";
import { digest, raised, reading as record, TOLD } from "../support/panel-rounds.ts";
import { OUTSIDER, PANEL, STATISTICS } from "../support/panel-who.ts";
import { MAIN, MORE, refused } from "../support/writing.ts";

const kept = (store: StandInStore) => JSON.parse(store.kept.get(FOLDER) ?? '{"all":[]}').all;

/** The records, once a reading of this person's with these points is in them: the first is about the words
 * that `reads` selects. */
const withFiled = (finding: string, who = "Li Wei", ...others: string[]): Told => {
  const told = structuredClone(TOLD);
  const round = told.rounds.find((one) => one.round === 2);
  if (!round) throw new Error("no second round");
  const points = [
    raised("r2-1", { finding, severity: "major", quote: COUNTED }),
    ...others.map((one, at) => raised(`r2-${at + 2}`, { finding: one })),
  ];
  const readings = [record(who, points)];
  round.reviewers.push({ ...OUTSIDER, asked: [{ reader: who, filed: true }], readings });
  return told;
};

/** What a reading that is filed can have otherwise than what was begun. */
type Its = Pick<Recorded, "verdict" | "summary"> & Pick<Raised, "severity" | "quote">;
function filedAs({ severity = "major", quote = COUNTED, ...its }: Partial<Its>): Told {
  const told = withFiled("Who counted?");
  const at = told.rounds.find((one) => one.round === 2)?.reviewers.at(-1);
  if (!at) throw new Error("no reviewer");
  const point = raised("r2-1", { finding: "Who counted?", severity, quote });
  at.readings = [record("Li Wei", [point], its)];
  return told;
}

describe("the paper", () => {
  test("is known by its digest before a word of it is shown", async () => {
    const one = personPage();
    const order: string[] = [];
    const push = one.jobs.push.bind(one.jobs);
    vi.spyOn(one.jobs, "push").mockImplementation((job) => {
      order.push(`${job.command} ${job.values.what ?? ""}`.trim());
      return push(job);
    });
    vi.spyOn(one.texts.asked, "push").mockImplementation((what) => order.push(`text ${what}`));
    await one.opens();
    expect(order).toEqual([
      ...["review", "text files", "text read", "text read"],
      ...["read results", "read references"],
    ]);
    expect(one.reading()).toMatchObject({ digest: DIGEST, who: "Li Wei", isBack: false });
    expect(one.paper().files.map(({ file }) => file)).toEqual([MAIN, MORE]);
  });

  test("is shown without the covering letter, which is no part of it", async () => {
    const one = personPage();
    const letter = {
      file: "letter.md",
      part: "letter",
      format: "markdown",
      digest: "",
      named_by: null,
    };
    const listed = await one.texts.text("text/files", {});
    if (listed.kind !== "given") throw new Error("no list");
    const { files } = listed.value as { files: object[] };
    one.texts.instead.set("text/files", {
      kind: "given",
      value: { files: [...files, letter], left_out: [] },
    });
    await one.opens();
    expect(one.paper().files.map(({ file }) => file)).toEqual([MAIN, MORE]);
  });

  test("is shown with its results as a reader sees them, and can only be read", async () => {
    const one = personPage();
    await one.opens();
    const sheet = one.paper().sheet(MAIN, "The text");
    expect(one.paper().sheet(MAIN, "The text")).toBe(sheet);
    expect(one.made).toHaveLength(1);
    expect(one.made[0]?.given).toMatchObject({ isRead: true, label: "The text" });
    expect(one.made[0]?.usable?.results.get("results.age.mean")?.shown).toBe("63.4");
    expect(one.paper().names).toBe("shown");
  });

  test("where its results cannot be had is shown with their names, which is known", async () => {
    const one = personPage();
    one.said.results = done(null, 2);
    await one.opens();
    expect(one.paper().names).toBe("written");
    expect(one.selects(AGED)?.quote).toBe(AGED);
  });

  test("is asked again what its results are where that gave way to what the person runs", async () => {
    const one = personPage();
    one.said.gaveWay = 2;
    await one.opens();
    expect(one.jobs.map(({ values }) => values.what).filter(Boolean)).toEqual([
      ...["results", "results", "results", "references"],
    ]);
    expect(one.paper().names).toBe("shown");
  });

  test("whose digest is not had, or a file of which cannot be read, is not shown", async () => {
    const one = personPage();
    one.said.instead = done(null, 2);
    await one.opens();
    expect(one.readings.state.paper).toMatchObject({
      kind: "not-run",
      done: { outcome: { exit: 2 } },
    });
    expect(one.texts.asked).toEqual([]);
    one.texts.held.add(MORE);
    await one.readings.show();
    expect(one.readings.state.paper).toMatchObject({ kind: "not-given", why: { kind: "refused" } });
    one.texts.held.clear();
    await one.readings.show();
    expect(one.paper().files).toHaveLength(2);
  });

  test("that is still being read as the person goes back is not shown later", async () => {
    const one = personPage();
    const { promise, resolve } = Promise.withResolvers<void>();
    one.texts.holds.set("text/files", promise);
    const opens = one.opens();
    await settled();
    expect(one.readings.busy).toBe(true);
    one.readings.leave();
    expect(one.readings.busy).toBe(false);
    resolve();
    await opens;
    expect(one.readings.state).toMatchObject({ at: null, paper: null, begun: [] });
  });
});

describe("the words a point is about", () => {
  test("are those that are selected, less what is empty around them", async () => {
    const one = personPage();
    await one.opens();
    expect(one.paper().selected(MAIN)).toBeNull();
    const from = `# Methods\n\n${COUNTED} `.length;
    expect(one.selects(` ${AGED}`)).toMatchObject({ from, source: AGED });
    expect(one.selects("\n\n")).toBeNull();
    expect(one.selects(COUNTED)).toEqual({
      ...{ file: MAIN, from: "# Methods\n\n".length, source: COUNTED, quote: COUNTED },
    });
  });

  test("are quoted as the paper prints them, a citation as it is written", async () => {
    const one = personPage();
    await one.opens();
    expect(one.selects(AGED)?.quote).toBe("They were 63.4 years old [@smith2020].");
  });

  test.each([
    ["a result that the app does not know", "They were {{results.age.mean}} or {{results.none}}."],
    ["a table, which is printed elsewhere", "See {{table.baseline}} and {{results.age.mean}}."],
    ["half of a name", "were {{results.age.mean}} years old {{results.age"],
  ])("are quoted as they are written where they hold %s", async (_, words) => {
    const one = personPage();
    one.texts.files.set(MAIN, `${words}.mean}}\n`);
    await one.opens();
    expect(one.selects(words)?.quote).toBe(words);
  });

  test("are led to where they are now, and nowhere once they are gone", async () => {
    const one = personPage();
    await one.opens();
    const about = one.selects(COUNTED);
    if (!about) throw new Error("nothing is selected");
    one.texts.files.set(MAIN, `# New\n\nA new line.\n\n${COUNTED}\n`);
    await one.readings.show();
    expect(one.paper().placeOf(about)).toEqual({ from: 20, to: 20 + COUNTED.length });
    one.texts.files.set(MAIN, "All else.\n");
    await one.readings.show();
    expect(one.paper().placeOf(about)).toBeNull();
    expect(one.paper().placeOf({ ...about, file: "manuscript/gone.md" })).toBeNull();
  });
});

describe("what is found", () => {
  test("is added, changed and taken out, each by itself", async () => {
    const one = personPage();
    await one.opens();
    const [first, second] = [one.readings.add(one.selects(COUNTED)), one.readings.add(null)];
    one.readings.typeOf(second, { words: "A fine start.", severity: "comment" });
    one.readings.typeOf(first, { severity: "major" });
    expect(one.reading().found).toEqual([
      { key: first, severity: "major", words: "", about: expect.objectContaining({ file: MAIN }) },
      { key: second, severity: "comment", words: "A fine start.", about: null },
    ]);
    one.readings.takeOut(second);
    // The name of one that is gone is not that of another that can be on the page with it.
    expect(one.readings.add(null)).not.toBe(first);
    expect(one.reading().found).toHaveLength(2);
  });

  test("lacks what it lacks, and is not looked for until it is whole", async () => {
    const one = personPage();
    await one.opens(" ");
    const key = one.readings.add(null);
    expect(missingOf(one.reading())).toEqual({
      ...{ who: true, verdict: true, severity: [key], words: [key] },
    });
    await one.readings.look();
    one.readings.type({ who: "Li Wei", verdict: "pass" });
    one.readings.typeOf(key, { words: "Good.", severity: null });
    await one.readings.look();
    expect(one.texts.finished).toEqual([]);
    one.readings.typeOf(key, { severity: "comment" });
    await one.readings.look();
    expect(one.texts.finished).toHaveLength(1);
  });
});

describe("a finished reading", () => {
  test("is looked for first, and is filed only after that, as it was", async () => {
    const one = personPage();
    await one.reads(AGED);
    one.readings.type({ who: " Li Wei ", summary: " It is short.\n" });
    await one.readings.file();
    expect(one.texts.finished).toEqual([]);
    await one.readings.look();
    expect(one.readings.state.last).toMatchObject({ said: { kind: "given" }, isLook: true });
    expect(one.readings.state.begun).toHaveLength(1);
    await one.readings.file();
    const reading = {
      ...{ schema: "manuscript-guard/finished-reading/1", round: 2, reviewer: "reviewer-2" },
      ...{ reader: "Li Wei", remit: OUTSIDER.remit, manuscript_sha256: DIGEST },
      ...{ verdict: "minor-revision", summary: "It is short." },
      findings: [
        {
          ...{ severity: "major", finding: "Who counted?" },
          quote: "They were 63.4 years old [@smith2020].",
        },
      ],
    };
    expect(one.texts.finished).toEqual([
      { reading, look: true },
      { reading, look: false },
    ]);
    expect(one.readings.state).toMatchObject({
      ...{ begun: [], at: null, paper: null, last: null, doing: null },
      filed: { ...WHICH, file: "review/round-2/reviewer-2.yaml" },
    });
    expect(one.made.every((each) => each.ended)).toBe(true);
  });

  test("is asked about again once a word of it is another", async () => {
    const one = personPage();
    await one.reads();
    await one.readings.look();
    one.readings.type({ summary: "More." });
    expect(one.readings.state.last).toBeNull();
    await one.readings.file();
    expect(one.texts.finished).toHaveLength(1);
    await one.readings.look();
    one.readings.notYet();
    await one.readings.file();
    expect(one.texts.finished.every(({ look }) => look)).toBe(true);
  });

  test("cannot be changed while it is filed, and what is typed as it is looked for is asked again", async () => {
    const one = personPage();
    await one.reads();
    const looking = Promise.withResolvers<void>();
    one.texts.holds.set("reading/finish", looking.promise);
    const looks = one.readings.look();
    one.readings.type({ summary: "More." });
    looking.resolve();
    await looks;
    expect(one.readings.state.last).toBeNull();
    await one.readings.look();
    const filing = Promise.withResolvers<void>();
    one.texts.holds.set("reading/finish", filing.promise);
    const files = one.readings.file();
    one.readings.type({ summary: "Too late." });
    one.readings.drop(WHICH);
    expect(one.reading().summary).toBe("More.");
    filing.resolve();
    await files;
    expect(one.texts.finished.at(-1)?.reading.summary).toBe("More.");
    expect(one.readings.state.begun).toEqual([]);
  });

  test("shows then who reads and what was written, as the project has it", async () => {
    const one = personPage();
    await one.who.look(FOLDER);
    await one.reads();
    await one.readings.look();
    // The same folder, as the person typed it another time.
    await one.who.look(`${FOLDER}/`);
    const before = one.jobs.length;
    await one.readings.file();
    expect(one.jobs.slice(before).map(({ values }) => values)).toEqual([
      { json: true },
      { panel: true, json: true },
    ]);
  });

  test.each([
    ["the paper has changed", refused(-32003, "changed"), { kind: "changed" }],
    ["Windows does not let it", refused(-32004, "in use"), { kind: "held", said: "in use" }],
    [
      "the engine refuses it",
      refused(-32602, "reading/finish: it is in round 2 already"),
      { kind: "refused", said: "it is in round 2 already" },
    ],
    ["the engine stopped", { kind: "lost" } as const, { kind: "lost" }],
    [
      "the answer cannot be read",
      {
        kind: "given",
        value: { file: "a", filed: false, findings: [], not_printed: null },
      } as const,
      { kind: "unread" },
    ],
  ])("that is not filed since %s stays, with why", async (_, answer, said) => {
    const one = personPage();
    await one.reads();
    await one.readings.look();
    one.texts.instead.set("reading/finish", answer);
    await one.readings.file();
    expect(one.readings.state.last).toEqual({ of: WHICH, said, isLook: false });
    expect(one.reading().found).toHaveLength(1);
    expect(one.readings.state.filed).toBeNull();
    // A yes is to what was said, and that was not a question.
    await one.readings.file();
    expect(one.texts.finished).toHaveLength(2);
  });

  test.each([
    ["it is filed, where it was only looked for", { filed: true }],
    ["it has no file", { file: null }],
    ["fewer points than it has", { findings: [] }],
    ["a word that is not known", { findings: [{ id: "r2-1", quote: "nearly", words: null }] }],
  ])("is not understood where the engine says %s", async (_, other) => {
    const one = personPage();
    await one.reads();
    const findings = [{ id: "r2-1", quote: "found", words: null }];
    const value = { file: "review/round-2/a.yaml", filed: false, findings, not_printed: null };
    one.texts.instead.set("reading/finish", { kind: "given", value: { ...value, ...other } });
    await one.readings.look();
    expect(one.readings.state.last?.said).toMatchObject({ kind: "unread" });
    await one.readings.file();
    expect(one.texts.finished).toHaveLength(1);
  });

  test("of a paper that is another by now waits for the person to have read it", async () => {
    const one = personPage();
    await one.reads();
    one.said.told = { ...TOLD, manuscript_sha256: digest("e") };
    await one.readings.show();
    expect(one.readings.isOther).toBe(true);
    await one.readings.look();
    expect(one.texts.finished).toEqual([]);
    one.readings.accept();
    expect(one.readings.isOther).toBe(false);
    await one.readings.look();
    expect(one.texts.finished[0]?.reading.manuscript_sha256).toBe(digest("e"));
  });
});

describe("what is not finished", () => {
  test("is there again after the app was closed, with the paper it is of", async () => {
    const store = new StandInStore();
    const first = personPage(store);
    await first.reads();
    await first.readings.keepNow();
    const one = personPage(store);
    one.said.told = { ...TOLD, manuscript_sha256: digest("e") };
    await one.who.look(FOLDER);
    expect(one.reading()).toEqual({ ...first.reading(), isBack: true });
    // Another name is not taken in the place of the one they gave.
    await one.opens("Somebody else");
    expect(one.reading().who).toBe("Li Wei");
    expect(one.readings.isOther).toBe(true);
  });

  test("is kept once there is something of the person's in it, and goes when they throw it away", async () => {
    const store = new StandInStore();
    const one = personPage(store);
    await one.opens();
    await one.readings.keepNow();
    expect(store.kept.size).toBe(0);
    const key = one.readings.add(null);
    await one.readings.keepNow();
    expect(kept(store)).toHaveLength(1);
    expect(kept(store)[0]).not.toHaveProperty("folder");
    one.readings.takeOut(key);
    await one.readings.keepNow();
    expect(store.kept.size).toBe(0);
    one.readings.add(null);
    one.readings.drop(WHICH);
    await one.readings.keepNow();
    expect(store.kept.size).toBe(0);
    expect(one.readings.state).toMatchObject({ at: null, begun: [] });
  });

  test("stays as the person goes back, unless nothing is in it", async () => {
    const one = personPage();
    await one.reads();
    one.readings.leave();
    expect(one.readings.state).toMatchObject({ at: null, begun: [{ reviewer: "reviewer-2" }] });
    expect(one.made.every((each) => each.ended)).toBe(true);
    await one.readings.goOn(WHICH);
    expect(one.reading().found).toHaveLength(1);
    const other = personPage();
    await other.opens();
    other.readings.leave();
    expect(other.readings.state.begun).toEqual([]);
  });

  test("goes once the records have it, and not for another's or for another point", async () => {
    const store = new StandInStore();
    const one = personPage(store);
    await one.reads();
    one.readings.leave();
    one.said.told = withFiled("Who counted?", "Ada");
    await one.wrote.look(FOLDER);
    one.said.told = withFiled("Something else.");
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toHaveLength(1);
    one.said.told = withFiled("Who\ncounted?");
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toEqual([]);
    await one.readings.keepNow();
    expect(store.kept.size).toBe(0);
  });

  test("stays where the person has found more than the records have", async () => {
    const one = personPage();
    await one.reads();
    one.readings.typeOf(one.readings.add(null), { severity: "minor", words: "Whose age?" });
    one.readings.leave();
    one.said.told = withFiled("Who counted?");
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toHaveLength(1);
    one.said.told = withFiled("Who counted?", "Li Wei", "Whose age?");
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toEqual([]);
  });

  test.each<[string, Partial<Its>]>([
    ["another verdict", { verdict: "pass" }],
    ["another word on the whole", { summary: "It does not hold." }],
    ["another weight of a point", { severity: "minor" }],
    ["a point about other words", { quote: AGED }],
    ["a point about none", { quote: null }],
  ])("stays where the records have a reading with %s", async (_, its) => {
    const one = personPage();
    await one.reads();
    one.readings.type({ summary: "It\nholds." });
    one.readings.leave();
    one.said.told = filedAs({ summary: "It holds.", ...its });
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toHaveLength(1);
    one.said.told = filedAs({ summary: "It holds." });
    await one.wrote.look(FOLDER);
    expect(one.readings.state.begun).toEqual([]);
  });

  test("keeps the name of its reviewer, whom the panel has no more", async () => {
    const one = personPage();
    await one.who.look(FOLDER);
    await one.reads();
    one.readings.leave();
    one.said.panel = { ...PANEL, digest: digest("b"), reviewers: [STATISTICS] };
    await one.who.change({ kind: "out", reviewer: OUTSIDER });
    await one.who.change({
      kind: "add",
      words: { role: "疫学者", remit: "Who is in it.", why: "" },
    });
    const added = one.jobs.flatMap(({ values }) => ("remit" in values ? [values.reviewer] : []));
    expect(added).toEqual(["reviewer-3"]);
    expect(one.readings.of(WHICH)?.role).toBe(OUTSIDER.role);
  });

  test("keeps the name of its reviewer where it could not be read when the person came", async () => {
    const store = new StandInStore();
    const first = personPage(store);
    await first.who.look(FOLDER);
    await first.reads();
    await first.readings.keepNow();
    store.says = "The process cannot access the file";
    const one = personPage(store);
    await one.who.look(FOLDER);
    expect(one.readings.onDisk(FOLDER).unread).not.toBeNull();
    one.said.panel = { ...PANEL, digest: digest("b"), reviewers: [STATISTICS] };
    await one.who.change({ kind: "out", reviewer: OUTSIDER });
    store.says = null;
    await one.who.change({
      kind: "add",
      words: { role: "疫学者", remit: "Who is in it.", why: "" },
    });
    const added = one.jobs.flatMap(({ values }) => ("remit" in values ? [values.reviewer] : []));
    expect(added).toEqual(["reviewer-3"]);
  });

  test("that cannot be read still lets nobody be added, who could be taken for its reviewer", async () => {
    const store = new StandInStore();
    store.kept.set(FOLDER, "{");
    store.says = "The process cannot access the file";
    const one = personPage(store);
    await one.who.look(FOLDER);
    const words = { role: "疫学者", remit: "Who is in it.", why: "" };
    const count = one.jobs.length;
    expect(await one.who.change({ kind: "add", words })).toBe(false);
    expect(one.jobs).toHaveLength(count);
    expect(one.who.state).toMatchObject({
      ...{ doing: null, last: { kind: "add", about: null, how: { kind: "unread" } } },
    });
    // Whoever is there already can be changed.
    expect(await one.who.change({ kind: "out", reviewer: OUTSIDER })).toBe(true);
    one.readings.discard(FOLDER);
    expect(await one.who.change({ kind: "add", words })).toBe(true);
    expect(one.who.state.last?.how).toEqual({ kind: "written" });
  });

  test("that the records have is not brought back where they were read first", async () => {
    const store = new StandInStore();
    const first = personPage(store);
    await first.reads();
    await first.readings.keepNow();
    const one = personPage(store);
    one.said.told = withFiled("Who counted?");
    await one.wrote.look(FOLDER);
    await one.who.look(FOLDER);
    expect(one.readings.state.begun).toEqual([]);
  });

  test("shows what the reviewer looks at as it is now", async () => {
    const one = personPage();
    await one.reads();
    one.readings.leave();
    await one.readings.open(FOLDER, 2, { ...OUTSIDER, role: null, remit: "The words." }, "");
    expect(one.reading()).toMatchObject({ role: null, remit: "The words.", who: "Li Wei" });
  });
});

/** A copy as the app makes it, but for this. */
const copyWith = (change: object, found: object = {}) => {
  const about = { file: MAIN, from: 11, source: COUNTED, quote: COUNTED };
  const one = { key: 1, severity: "major", words: "Who?", about, ...found };
  const begun = {
    ...{ round: 2, reviewer: "reviewer-2", role: null, remit: "All.", who: "Li Wei" },
    ...{ digest: DIGEST, found: [one], verdict: null, summary: "" },
  };
  return JSON.stringify({ all: [{ ...begun, ...change }] });
};

test("a copy as the app makes it is read", async () => {
  const store = new StandInStore();
  store.kept.set(FOLDER, copyWith({}));
  const one = personPage(store);
  await one.who.look(FOLDER);
  expect(one.readings.onDisk(FOLDER)).toMatchObject({ unread: null, isThere: true });
  expect(one.reading().found).toHaveLength(1);
});

test.each([
  ["is no JSON", '{"all": ['],
  ["is of no round", copyWith({ round: "2" })],
  ["is of no reviewer", copyWith({ reviewer: null })],
  ["has a verdict of another kind", copyWith({ verdict: "maybe" })],
  ["has no list of points", copyWith({ found: null })],
  ["has a point of no name", copyWith({}, { key: null })],
  ["has a point that is serious in another way", copyWith({}, { severity: "fatal" })],
  ["has a point about what is no text", copyWith({}, { about: { file: MAIN } })],
])("a copy that %s is said, and nothing of it is shown", async (_, copy) => {
  const store = new StandInStore();
  store.kept.set(FOLDER, copy);
  const one = personPage(store);
  await one.who.look(FOLDER);
  expect(one.readings.onDisk(FOLDER)).toMatchObject({ unread: { said: null }, isThere: false });
  expect(one.readings.state.begun).toEqual([]);
  await one.readings.keepNow();
  expect(store.kept.get(FOLDER)).toBe(copy);
});
