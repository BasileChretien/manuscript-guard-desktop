// The co-authors of a paper: where they stand, followed as the files change, the pages that are made for
// them, and a file that came back, which is recorded as it was shown or not at all.

import { expect, test } from "vitest";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import type { Standing } from "../../src/co-authors/told.ts";
import { answerIn, hasNew, isOlder, toSee } from "../../src/co-authors/told.ts";
import type { Outcome } from "../../src/engine/client.ts";
import type { Commented } from "../../src/panel/comments.ts";
import { answerablesOf } from "../../src/panel/told.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ADA,
  APPROVALS,
  approved,
  BLAISE,
  CLEO,
  commented,
  given,
  look,
  looks,
  makes,
  NOBODY_YET,
  PAGES,
  PRINT,
  person,
  returned,
  reviews,
  SOME_ANSWERED,
  stands,
} from "../support/co-authors.ts";
import { panelOf } from "../support/panel-answers.ts";

const STATUS = { command: "checker", values: { verb: "status", json: true }, folder: ROOT };
const APPROVED = { command: "approve", values: { json: true }, folder: ROOT };
/** What says the comments. */
const REVIEW = { command: "review", values: { json: true }, folder: ROOT };
const BACK = ["C:\\back\\answers-ada.json"];
const LOOKS = { verb: "import", answers: BACK, json: true, dry_run: true };
const RECORDS = { verb: "import", answers: BACK, json: true, agreed: PRINT };

/** The page of a paper, once the engine has said where they stand and that there is no comment. */
async function read(told: Standing = NOBODY_YET, comments: readonly Commented[] = []) {
  const one = engine();
  const open = project();
  const panel = panelOf(one.turns);
  const all = new CoAuthors(one.turns, panel);
  const people = all.of(ROOT);
  const last = () => one.jobs.at(-1)?.job;
  const leave = people.enter(open);
  /** The engine says where they stand, who approved, and what the comments are where it is asked. */
  const stand = async (now = told) => {
    await settled();
    await one.ends(stands(now));
    await one.ends(approved());
    if (last()?.command === "review") await one.ends(reviews(comments));
  };
  await stand();
  return { ...one, open, panel, all, people, leave, stand, last };
}

/** The same with a file that came back, once the engine has said what it says. */
async function back(said: Outcome = looks(look())) {
  const page = await read();
  void page.people.bring(BACK);
  await settled();
  await page.ends(said);
  return page;
}

test("they are the same for a folder however that is written, and others for another", () => {
  const all = new CoAuthors(engine().turns, panelOf(engine().turns));
  expect(all.of("c:\\papers\\論文\\")).toBe(all.of(ROOT));
  expect(all.of("C:/papers/two")).not.toBe(all.of(ROOT));
});

test("where they stand is read as the person comes, and nothing else is run", async () => {
  const { jobs, people } = await read();
  expect(jobs.map(({ job, own }) => [job, own])).toEqual([
    [STATUS, false],
    [APPROVED, false],
    [REVIEW, false],
  ]);
  expect(people.state).toMatchObject({
    ...{ standing: NOBODY_YET, approvals: APPROVALS, failed: null, doing: null },
    ...{ ticked: [], made: null, came: null },
  });
});

test("what the engine could not say is told with why, and what was read before stays", async () => {
  const { ends, people } = await read();
  for (const how of [done({ schema: "manuscript-guard/checker-status/2" }), done(null, 2)]) {
    void people.look();
    await settled();
    await ends(how, "manuscript-guard: paper.yaml: bad\n");
    const said = "manuscript-guard: paper.yaml: bad\n";
    expect(people.state).toMatchObject({ standing: NOBODY_YET, doing: null });
    expect(people.state.failed).toEqual({ outcome: how, said });
  }
});

test("that nothing can be asked yet is an answer of the engine's, and no failure", async () => {
  const refused = { code: "items", says: "there is nothing to ask yet", file: null };
  const { ends, people, stand } = await read();
  void people.look();
  await settled();
  await ends(stands({ ...NOBODY_YET, refused, counts: null, people: [] }, 2));
  await ends(approved());
  expect(people.state).toMatchObject({ failed: null, standing: { refused } });
  void people.look();
  await stand();
  expect(people.state.standing?.refused).toBeNull();
});

test("where nobody can say who approved, the rest is there all the same", async () => {
  const { ends, people } = await read();
  void people.look();
  await settled();
  await ends(stands(SOME_ANSWERED));
  await ends(done(null, 2), "manuscript-guard: authors.yaml: bad\n");
  expect(people.state).toMatchObject({ standing: SOME_ANSWERED, approvals: null, failed: null });
});

test("it is read again when a file changes, once they are still, and as the app's own", async () => {
  const { jobs, open, stand, people } = await read();
  await open.becomes({ changing: true, changes: 1 });
  expect(jobs).toHaveLength(3);
  await open.becomes({ changing: false });
  expect(jobs.slice(3).map(({ job, own }) => [job, own])).toEqual([[STATUS, true]]);
  // Nobody asked, so the page does not say that it reads.
  expect(people.state.doing).toBeNull();
  await stand(SOME_ANSWERED);
  expect(jobs.at(-1)?.own).toBe(true);
  expect(people.state.standing).toMatchObject(SOME_ANSWERED);
  expect(jobs).toHaveLength(6);
});

test("a reading that gave way to what the person runs is made again, at either half of it", async () => {
  const { jobs, ends, open, stand, people } = await read();
  await open.becomes({ changes: 1 });
  await ends({ kind: "stopped" });
  await ends(stands(NOBODY_YET));
  await ends({ kind: "stopped" });
  expect(jobs.slice(3).map(({ job }) => job)).toEqual([STATUS, STATUS, APPROVED, STATUS]);
  expect(people.state).toMatchObject({ failed: null, approvals: APPROVALS });
  await stand(SOME_ANSWERED);
  expect(people.state.standing).toMatchObject(SOME_ANSWERED);
});

test("it follows no file once the person has left", async () => {
  const { jobs, open, leave } = await read();
  leave();
  expect(open.watched).toBe(0);
  await open.becomes({ changes: 1 });
  expect(jobs).toHaveLength(3);
});

test("a page is made for those that are ticked, and for no other", async () => {
  const cases = [
    [[ADA], { name: ADA }],
    [[CLEO, ADA], { every: true, leave_out: [BLAISE] }],
    [[ADA, BLAISE, CLEO], { every: true }],
    // Who has gone from the authors since is not asked for.
    [["Dora Gone", BLAISE], { name: BLAISE }],
  ] as const;
  for (const [ticked, whom] of cases) {
    const { last, people } = await read();
    people.tick(ticked);
    void people.make();
    await settled();
    expect(last()).toEqual({
      ...{ command: "checker", folder: ROOT },
      values: { verb: "build", json: true, ...whom },
    });
  }
});

test("with nobody ticked, or nobody a page can be made for, none is made", async () => {
  const twice = person(ADA, { why: "authors.yaml has two authors of this name" });
  const other = person("Eve Else", { author: false });
  const { jobs, people } = await read({ ...NOBODY_YET, people: [twice, other] });
  await people.make();
  people.tick([ADA, "Eve Else"]);
  expect(people.chosen).toEqual([]);
  await people.make();
  expect(jobs).toHaveLength(3);
});

test("once the pages are made they are said, nobody is ticked, and it is read again", async () => {
  const { ends, last, people, stand } = await read();
  people.tick([ADA, CLEO]);
  void people.make();
  expect(people.state.doing).toBe("making");
  await settled();
  await ends(makes(PAGES));
  expect(people.state).toMatchObject({ doing: "answered", made: { pages: PAGES }, ticked: [] });
  expect(last()).toEqual(STATUS);
  await stand(SOME_ANSWERED);
  expect(people.state).toMatchObject({ doing: null, standing: SOME_ANSWERED });
});

test("where they were not made, that is said with why, and who was ticked still is", async () => {
  const refused = { code: "works", says: "no page is written while a work is missing", file: null };
  for (const [how, made] of [
    [makes({ ...PAGES, refused, pages: [] }, 2), { pages: { refused } }],
    [{ kind: "late" }, { failed: { outcome: { kind: "late" } } }],
  ] as const) {
    const { ends, people, stand } = await read();
    people.tick([ADA]);
    void people.make();
    await settled();
    await ends(how);
    await stand();
    expect(people.state).toMatchObject({ doing: null, made, ticked: [ADA] });
  }
});

test("what is asked for while it reads waits for that, and is not lost", async () => {
  const one = engine();
  const people = new CoAuthors(one.turns, panelOf(one.turns)).of(ROOT);
  people.enter(project());
  void people.bring(BACK);
  // The page says at once what it does with the file.
  expect(people.state).toMatchObject({ doing: "looking", came: { files: BACK, look: null } });
  expect(one.jobs.map(({ job }) => job)).toEqual([]);
  await settled();
  await one.ends(stands(NOBODY_YET));
  await one.ends(approved());
  expect(one.jobs.map(({ job }) => job)).toEqual([
    STATUS,
    APPROVED,
    { command: "checker", values: LOOKS, folder: ROOT },
  ]);
  await one.ends(looks(look()));
  expect(people.state).toMatchObject({ doing: null, came: { look: look() } });
});

test("a file that came back is looked at, which records nothing", async () => {
  const { jobs, people } = await back();
  expect(jobs.at(-1)?.job.values).toEqual(LOOKS);
  expect(jobs).toHaveLength(4);
  expect(people.state.came).toEqual({
    files: BACK,
    look: expect.anything(),
    failed: null,
    went: null,
  });
  expect(people.state.came?.look).toMatchObject(look());
});

test("of files that came one after another, the last are looked at and the others are not", async () => {
  const { jobs, ends, people } = await read();
  void people.bring(BACK);
  const next = ["C:\\back\\b.json"];
  await settled();
  void people.bring(next);
  // What the first of them says is no longer what the page is about.
  await ends(looks(look()));
  expect(people.state.came).toMatchObject({ files: next, look: null });
  expect(jobs.at(-1)?.job.values).toMatchObject({ answers: next, dry_run: true });
  await ends(looks(look({ files: [] })));
  expect(people.state.came?.look?.files).toEqual([]);
});

test("a file the engine says nothing of is told with why", async () => {
  const { people, jobs } = await back({ kind: "refused", said: "no" });
  expect(people.state.came).toMatchObject({ look: null, failed: { outcome: { kind: "refused" } } });
  await people.record();
  expect(jobs).toHaveLength(4);
});

test("on the yes what was shown is recorded, by its fingerprint, and it is read again", async () => {
  const { ends, last, people, stand } = await back();
  void people.record();
  expect(people.state.doing).toBe("recording");
  await settled();
  expect(last()).toEqual({ command: "checker", values: RECORDS, folder: ROOT });
  await ends(looks(look({ written: true })));
  expect(people.state).toMatchObject({ doing: "answered", came: { went: "recorded" } });
  await stand(SOME_ANSWERED);
  expect(people.state).toMatchObject({ doing: null, standing: SOME_ANSWERED });
});

test("how the yes went is told also where other files came meanwhile, which wait", async () => {
  const { jobs, ends, people, stand } = await back();
  void people.record();
  await settled();
  const next = ["C:\\back\\b.json"];
  people.take(next);
  await ends(looks(look({ written: true })));
  // It is on the page by now, and where they stand is read: what comes waits still.
  people.take(next);
  await stand();
  expect(people.state).toMatchObject({ came: { files: BACK, went: "recorded" }, waiting: next });
  expect(jobs.filter(({ job }) => job.values.answers === next)).toEqual([]);
});

test("what is recorded is not recorded again on another press", async () => {
  const { jobs, ends, people, stand } = await back();
  void people.record();
  void people.record();
  await settled();
  await ends(looks(look({ written: true })));
  await stand();
  const before = jobs.length;
  await people.record();
  expect(jobs).toHaveLength(before);
  expect(jobs.filter(({ job }) => "agreed" in job.values)).toHaveLength(1);
});

test("where something changed since it was shown, nothing is recorded, and the next yes is to that", async () => {
  const { ends, last, people, stand } = await back();
  const refused = { code: "not-agreed", says: "not what was agreed to", file: null };
  void people.record();
  await settled();
  await ends(looks(look({ refused, fingerprint: "f".repeat(16), files: [] }), 2));
  await stand();
  expect(people.state.came).toMatchObject({ went: "changed", look: { files: [] } });
  void people.record();
  await settled();
  expect(last()?.values).toMatchObject({ agreed: "f".repeat(16) });
});

test("where the record could not be written, the engine's reason is kept", async () => {
  const { ends, people, stand } = await back();
  const refused = { code: "not-written", says: "a spreadsheet has it open", file: null };
  void people.record();
  await settled();
  await ends(looks(look({ refused, files: [] }), 2));
  await stand();
  expect(people.state.came).toMatchObject({ went: "refused", look: { refused } });
});

test("where the engine refused nothing and wrote nothing, it is not said that it is recorded", async () => {
  const { ends, people, stand } = await back();
  void people.record();
  await settled();
  await ends(looks(look({ written: false }), 1));
  await stand();
  expect(people.state.came).toMatchObject({ went: "refused", look: { refused: null } });
});

test("where the engine gave no answer to a yes, it is not said that nothing was recorded", async () => {
  for (const kind of ["late", "lost", "stopped"] as const) {
    const { ends, people, stand } = await back();
    void people.record();
    await settled();
    await ends({ kind });
    await stand();
    // What was shown can be recorded by now, so it is no longer there to say yes to.
    expect(people.state.came, kind).toMatchObject({ went: "not-known", look: null });
  }
});

test("where a yes did not begin, what was shown is still there to say yes to", async () => {
  const { ends, people, stand } = await back();
  const busy = { kind: "busy", command: "build", isElsewhere: false } as const;
  void people.record();
  await settled();
  await ends(busy);
  await stand();
  expect(people.state.came).toMatchObject({
    ...{ went: "refused", failed: { outcome: busy } },
    look: { fingerprint: PRINT },
  });
});

test("the files can be left, but not while they are being recorded", async () => {
  const { ends, people, stand } = await back();
  void people.record();
  people.leave();
  expect(people.state.came).not.toBeNull();
  await settled();
  await ends(looks(look({ written: true })));
  await stand();
  people.leave();
  expect(people.state.came).toBeNull();
});

test("what it waits for is said, and no longer once it has begun", async () => {
  const { jobs, people } = await read();
  void people.look();
  await settled();
  jobs.at(-1)?.say({ kind: "waiting", command: "build" });
  expect(people.state.waitsFor).toBe("build");
  jobs.at(-1)?.say({ kind: "begun" });
  expect(people.state.waitsFor).toBeNull();
});

test("each answer that is not a plain yes is to be seen, and what is recorded already is not", () => {
  const replaces = { status: "wrong", note: "", at: null };
  const answers = [
    given({ id: "yes" }),
    given({ id: "wrong", status: "wrong" }),
    given({ id: "unsure", status: "unsure" }),
    given({ id: "changed", became: "changed" }),
    given({ id: "by hand", status: "maybe", became: "not-recorded" }),
    given({ id: "taken back", replaces }),
    given({ id: "known", status: "wrong", became: "already" }),
    // Their page takes a word beside a yes, and it is recorded with it.
    given({ id: "yes, but", note: "right, but the source rounds to 2.7" }),
    given({ id: "only spaces", note: " \n" }),
  ];
  expect(toSee(returned({ answers })).map(({ id }) => id)).toEqual([
    ...["wrong", "unsure", "changed", "by hand", "taken back", "yes, but"],
  ]);
  expect(answerIn("maybe")).toBeNull();
  expect(answerIn("code")).toBe("code");
});

test("an answer that takes the place of a later one is known, across time zones", () => {
  const at = "2026-12-30T09:00:00+09:00";
  const after = (then: string | null) =>
    isOlder(given({ at, replaces: { status: "ok", note: "", at: then } }));
  expect(after("2026-12-30T01:00:00+00:00")).toBe(true);
  expect(after("2026-12-29T23:00:00+00:00")).toBe(false);
  // The engine does not always know when.
  expect(after(null)).toBe(false);
  expect(isOlder(given({ at: null, replaces: { status: "ok", note: "", at } }))).toBe(false);
  expect(isOlder(given({ at }))).toBe(false);
});

test("there is something to record in an answer that is new, or a note, and not otherwise", () => {
  const known = given({ became: "already" });
  const refused = given({ became: "not-recorded" });
  const filing = { file: "review/a.yaml", refused: null, filed: [], already: 2, reworded: [] };
  const note = { id: "c1", text: "say why", anchored: "We did" };
  const all = (more: Parameters<typeof returned>[0]) => hasNew(look({ files: [returned(more)] }));
  expect(all({ answers: [known, refused] })).toBe(false);
  expect(all({ answers: [known, given({ became: "gone" })] })).toBe(true);
  expect(all({ answers: [], comments: [filing] })).toBe(false);
  expect(all({ answers: [], comments: [filing, { ...filing, filed: [note] }] })).toBe(true);
});

/** The engine's reading of the comments, which nothing else of the page is. */
const readings = ({ jobs }: Pick<Awaited<ReturnType<typeof read>>, "jobs">) =>
  jobs.filter(({ job }) => job.command === "review");

test("the comments are read once it is known where they stand, as those of this paper", async () => {
  const { panel, people } = await read(NOBODY_YET, [commented()]);
  expect(panel.wrote.state).toMatchObject({ folder: ROOT, doing: false, failed: null });
  expect(panel.wrote.state.told?.comments).toEqual([commented()]);
  expect(people.reviews).toBe(panel);
});

test("they are read again after a change of the files, as the app's own, which holds nothing up", async () => {
  const page = await read();
  await page.open.becomes({ changes: 1 });
  await page.ends(stands(NOBODY_YET));
  await page.ends(approved());
  expect(readings(page).map(({ own }) => own)).toEqual([false, true]);
  expect(page.panel.held).toBe(false);
  await page.ends(reviews([commented()]));
  expect(page.panel.wrote.state.told?.comments).toHaveLength(1);
});

test("they are read again once what came back is on record, and when the person asks", async () => {
  const page = await back();
  void page.people.record();
  await settled();
  await page.ends(looks(look({ written: true })));
  expect(readings(page)).toHaveLength(1);
  await page.stand();
  expect(readings(page)).toHaveLength(2);
  void page.people.look();
  await page.stand();
  expect(readings(page).map(({ own }) => own)).toEqual([false, false, false]);
});

test("making pages changes no comment, so they are not read for that", async () => {
  const page = await read();
  page.people.tick([ADA]);
  void page.people.make();
  await settled();
  await page.ends(makes(PAGES));
  await page.stand();
  expect(readings(page)).toHaveLength(1);
});

test("where those of another paper were read meanwhile, these are read again, once, and only while the person is here", async () => {
  const page = await read(NOBODY_YET, [commented()]);
  const { wrote } = page.panel;
  void wrote.look("C:/papers/two");
  await page.ends(reviews([]));
  expect(readings(page).map(({ job }) => job.folder)).toEqual([ROOT, "C:/papers/two", ROOT]);
  await page.ends(reviews([commented()]));
  expect(wrote.state).toMatchObject({ folder: ROOT, doing: false });
  page.leave();
  void wrote.look("C:/papers/two");
  await page.ends(reviews([]));
  expect(wrote.state.folder).toBe("C:/papers/two");
  expect(readings(page)).toHaveLength(4);
});

test("an answer that ends in another paper does not put that paper's comments here", async () => {
  const OTHER = "C:/papers/two";
  const one = engine();
  const panel = panelOf(one.turns);
  void panel.wrote.look(OTHER);
  await settled();
  await one.ends(reviews([commented()]));
  const [point] = panel.wrote.state.told ? answerablesOf(panel.wrote.state.told) : [];
  if (!point) throw new Error("no comment");
  void panel.answers.write(OTHER, point, { kind: "done", words: "We say so now." });
  await settled();
  const saving = one.jobs.at(-1);
  // It waits for the tool of an agent. The person goes to another paper, which has no comment.
  const leave = new CoAuthors(one.turns, panel).of(ROOT).enter(project());
  await settled();
  const ends = (of: typeof saving, how: Outcome) => {
    of?.end(how);
    return settled();
  };
  await ends(one.jobs.at(-1), stands(NOBODY_YET));
  await ends(one.jobs.at(-1), approved());
  await ends(saving, done(null, 2));
  for (const each of one.jobs.filter(({ job }) => job.command === "review").slice(1))
    await ends(each, reviews(each.job.folder === OTHER ? [commented()] : []));
  for (const each of one.jobs.slice(4))
    await ends(each, reviews(each.job.folder === OTHER ? [commented()] : []));
  await settled();
  expect(panel.wrote.state.folder).toBe(ROOT);
  expect(panel.wrote.state.told?.comments).toEqual([]);
  leave();
});

test("a change that comes while they are being read is not missed", async () => {
  const page = await read();
  void page.panel.wrote.look(ROOT);
  await settled();
  const first = page.jobs.at(-1);
  await page.open.becomes({ changes: 1 });
  await page.ends(stands(NOBODY_YET));
  await page.ends(approved());
  expect(readings(page)).toHaveLength(2);
  first?.end(reviews([]));
  await settled();
  expect(readings(page)).toHaveLength(3);
});

test("what the engine could not say of them is not asked for over and over", async () => {
  const page = await read();
  void page.people.look();
  await settled();
  await page.ends(stands(NOBODY_YET));
  await page.ends(approved());
  await page.ends(done(null, 2), "manuscript-guard: review/comments/a.yaml: bad\n");
  expect(page.panel.wrote.state.failed?.said).toContain("bad");
  expect(readings(page)).toHaveLength(2);
});
