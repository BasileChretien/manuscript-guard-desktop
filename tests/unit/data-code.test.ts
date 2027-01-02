// The data and the code of a paper: what the file to deposit would hold, followed as the files change, what
// the authors say of it, each written on a press of its own, and the making of the file.

import { afterEach, expect, test, vi } from "vitest";
import { Desk } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Outcome } from "../../src/engine/client.ts";
import {
  commandsFor,
  DataAndCode,
  type DataCodeOf,
  isEmpty,
  isTyped,
  licencesOf,
  type Setting,
  standingOf,
} from "../../src/send/data-code.ts";
import type { Packaged } from "../../src/send/packaged.ts";
import { done, engine, project, settled } from "../support/ai-use.ts";
import {
  ABLE,
  AGES,
  CODES,
  halted,
  held,
  input,
  MADE_UP,
  MAKES,
  made,
  NO_LICENCE_FILE,
  NO_LOCK,
  NO_REQUEST,
  planned,
  REGISTER,
  SETS,
  says,
} from "../support/data-code.ts";
import { ROOT } from "../support/send.ts";

const PLAN = { command: "package", values: { json: true, dry_run: true }, folder: ROOT };
const MAKE = { command: "package", values: { json: true }, folder: ROOT };
const sets = (setting: Setting, ...value: string[]) => ({
  ...{ command: "set", folder: ROOT, values: { key: `package.${setting}`, value } },
});
const WRITTEN = done(null, 0);
const REFUSED = done(null, 2);
type Plan = ReturnType<typeof planned>;

/** The page of a paper, before the engine has said anything. */
function came() {
  const one = engine();
  const open = project();
  void open.becomes({ folder: ROOT, unwatched: null });
  const files = new DataAndCode(one.turns).of(ROOT);
  const leave = files.enter(open);
  const asked = () => one.jobs.map(({ job }) => job);
  return { ...one, open, files, leave, asked };
}
/** The same, once it has said this. */
async function read(plan: Plan = planned()) {
  const one = came();
  await one.ends(says(plan));
  /** Ends the writing, and the reading after it with this. */
  const writes = async (how: Outcome, now: Plan | Outcome, said = "") => {
    await one.ends(how, said);
    await one.ends("kind" in now ? (now as Outcome) : says(now as Plan));
  };
  return { ...one, writes };
}
const stands = ({ state }: DataCodeOf) => standingOf(state, null);
const told = ({ state }: DataCodeOf) => state.told as Packaged;
const typed = (files: DataCodeOf, setting: Setting) =>
  isTyped(setting, told(files), files.state.drafts);

afterEach(() => {
  vi.useRealTimers();
});

test("it is the same for a folder however that is written, and another for another", () => {
  const all = new DataAndCode(engine().turns);
  expect(all.of("c:/papers/論文/")).toBe(all.of(ROOT));
  expect(all.of("C:/papers/two")).not.toBe(all.of(ROOT));
});

test("what the file would hold is read as the person comes, and nothing is made or written", async () => {
  const { jobs, files } = came();
  expect(stands(files)).toEqual({ kind: "reading" });
  // As the app's own, so that it gives way to what the person presses meanwhile.
  expect(jobs.map(({ job, own }) => [job, own])).toEqual([[PLAN, true]]);
  jobs[0]?.end(says(planned()));
  await settled();
  expect(stands(files)).toEqual({ kind: "ready" });
  expect(jobs).toHaveLength(1);
});

test("what keeps the file from being made is counted, and what is only to look at is not", async () => {
  const { files } = await read(held(NO_LOCK, NO_LICENCE_FILE, NO_REQUEST));
  expect(stands(files)).toEqual({ kind: "left", count: 2 });
  expect(stands((await read(held(NO_LOCK))).files)).toEqual({ kind: "ready" });
  expect(stands((await read(halted("no project"))).files)).toEqual({ kind: "stopped" });
});

test("where its own reading gave way to what the person ran, it is read again, and is no failure", async () => {
  const { asked, files, ends } = came();
  await ends({ kind: "stopped" });
  expect(files.state.failed).toBeNull();
  expect(asked()).toEqual([PLAN, PLAN]);
  await ends(says(planned()));
  expect(stands(files)).toEqual({ kind: "ready" });
});

test("it is read again when a file changes, and no longer once they left", async () => {
  const { jobs, open, files, ends, leave } = await read(held(NO_REQUEST));
  await open.becomes({ changing: true, changes: 1 });
  expect(jobs).toHaveLength(1);
  await open.becomes({ changing: false, changes: 2 });
  await ends(says(planned()));
  expect(jobs.map(({ own }) => own)).toEqual([true, true]);
  expect(stands(files)).toEqual({ kind: "ready" });
  leave();
  await open.becomes({ changes: 3 });
  expect(jobs).toHaveLength(2);
});

test("one that could not be read is not known, and what was said before is kept", async () => {
  const { open, files, ends } = await read();
  await open.becomes({ changes: 1 });
  await ends(done({ half: true }), "it broke");
  expect(stands(files)).toEqual({ kind: "unknown" });
  expect(files.state).toMatchObject({ failed: { said: "it broke" }, told: { licence: ["MIT"] } });
});

test("the whole list is written: the person's choice, and what they are not asked about as it is", async () => {
  const listed = { ...MADE_UP, shared: true };
  const lost = { ...REGISTER, shared: true };
  const { asked, files } = await read(planned({ inputs: [AGES, CODES, listed, lost] }));
  files.fill("share", { "data/ages.csv": true });
  expect(asked()).toHaveLength(1);
  void files.write("share");
  // Nothing lets one go that is declared restricted, and the engine refuses a list that names it.
  expect(asked().at(-1)).toEqual(
    sets("share", "data/ages.csv", "data/codes.txt", "data/made-up.csv"),
  );
});

test("an empty list is written where the person takes the last one off", async () => {
  const { asked, files } = await read();
  files.fill("share", { "data/codes.txt": false });
  void files.write("share");
  expect(asked().at(-1)).toEqual(sets("share"));
});

test("a choice is put on the list as the project has it at the press", async () => {
  const { asked, open, files, ends } = await read();
  files.fill("share", { "data/ages.csv": true });
  // Somebody writes another in the list, in an editor.
  const other = input("data/other.csv", { shared: true, code: "shared" });
  await open.becomes({ changing: true, changes: 1 });
  void files.write("share");
  expect(asked().slice(1)).toEqual([PLAN]);
  expect(files.state.doing).toBe("writing");
  await ends(says(planned({ inputs: [AGES, CODES, other] })));
  expect(asked().at(-1)).toEqual(
    sets("share", "data/ages.csv", "data/codes.txt", "data/other.csv"),
  );
});

test("of a project that is not watched, the list is read again at the press", async () => {
  const { asked, open, files, ends } = await read();
  await open.becomes({ unwatched: "it is on another computer" });
  files.fill("share", { "data/ages.csv": true });
  const before = asked().length;
  void files.write("share");
  // Nobody says so, and a co-author has taken the other one off meanwhile.
  expect(asked().slice(before)).toEqual([PLAN]);
  await ends(says(planned({ inputs: [AGES, input("data/codes.txt")] })));
  expect(asked().at(-1)).toEqual(sets("share", "data/ages.csv"));
});

test("what was read while the files were changing is read again at the press", async () => {
  const { asked, open, files, ends } = await read();
  files.fill("share", { "data/ages.csv": true });
  await open.becomes({ changing: true, changes: 1 });
  void files.look();
  await ends(says(planned()));
  // They still change, and that is told only once.
  void files.write("share");
  expect(asked()).toEqual([PLAN, PLAN, PLAN]);
});

test("nothing is written of a list that could not be read at the press", async () => {
  const { asked, open, files, ends } = await read();
  files.fill("share", { "data/ages.csv": true });
  await open.becomes({ changing: true, changes: 1 });
  void files.write("share");
  await ends({ kind: "late" });
  expect(asked()).toEqual([PLAN, PLAN]);
  expect(files.state).toMatchObject({ doing: null, last: { of: "share", kind: "unread" } });
  expect(files.state.drafts.share).toEqual({ "data/ages.csv": true });
});

test("the licences are fields: what the project has, what is typed in their place, and no empty one", async () => {
  const three = planned({ licence: ["MIT", "CC-BY-4.0", "LicenseRef-ours"] });
  const { asked, files } = await read(three);
  files.fill("licence", { 1: " CC0-1.0 ", 3: "" });
  expect(licencesOf(told(files), files.state.drafts)).toEqual([
    ...["MIT", " CC0-1.0 ", "LicenseRef-ours", ""],
  ]);
  void files.write("licence");
  expect(asked().at(-1)).toEqual(sets("licence", "MIT", "CC0-1.0", "LicenseRef-ours"));
  // One field at least, where the project names none.
  expect(
    licencesOf({ ...told(files), licence: [] }, { ...files.state.drafts, licence: {} }),
  ).toEqual([""]);
});

test("how to ask for the rest goes on one line, with a space where a line ended", async () => {
  const { asked, files } = await read();
  files.fill("request", " Ask the register.\nIt takes\ta month.\r\n");
  void files.write("request");
  expect(asked().at(-1)).toEqual(sets("request", "Ask the register. It takes a month."));
});

test("it is written once the engine did and the project was read again", async () => {
  const { asked, jobs, files, ends } = await read();
  files.fill("doi", "https://doi.org/10.5281/zenodo.12");
  expect(typed(files, "doi")).toBe(true);
  void files.write("doi");
  expect(asked().at(-1)).toEqual(sets("doi", "https://doi.org/10.5281/zenodo.12"));
  expect(jobs.at(-1)?.own).toBe(false);
  expect(files.state).toMatchObject({ doing: "writing", last: null });
  await ends(WRITTEN);
  expect(asked().at(-1)).toEqual(PLAN);
  expect(files.state).toMatchObject({ doing: "answered", last: null });
  await ends(says(planned({ doi: "10.5281/zenodo.12" })));
  expect(files.state).toMatchObject({ doing: null, last: { of: "doi", kind: "written" } });
  // The field has what the project says, in the engine's own form.
  expect(files.state.drafts.doi).toBeNull();
  expect(typed(files, "doi")).toBe(false);
});

test("a refusal leaves what was typed, and is of that one alone", async () => {
  const { files, writes } = await read();
  files.fill("licence", { 0: "MITT" });
  void files.write("licence");
  await writes(REFUSED, planned(), "no such identifier");
  expect(files.state.last).toMatchObject({
    ...{ of: "licence", kind: "not", said: "no such identifier" },
  });
  expect(files.state.drafts.licence).toEqual({ 0: "MITT" });
});

test("what the person left alone follows the project after a refusal", async () => {
  const { asked, files, writes } = await read(planned({ licence: ["MIT", "CC-BY-4.0"] }));
  files.fill("licence", { 0: "MITT" });
  void files.write("licence");
  await writes(REFUSED, planned({ licence: ["MIT", "CC0-1.0"] }));
  files.fill("licence", { 0: "Apache-2.0" });
  void files.write("licence");
  expect(asked().at(-1)).toEqual(sets("licence", "Apache-2.0", "CC0-1.0"));
});

test.each([["request"], ["licence"], ["share"]] as const)(
  "what is filled in for %s while the engine writes stays filled in",
  async (setting) => {
    const { files, writes } = await read();
    const [first, then, left] = {
      request: ["Ask A.", "Ask A or B.", "Ask A or B."],
      licence: [{ 0: "MIT", 1: "CC0-1.0" }, { 0: "MIT", 1: "CC-BY-4.0" }, { 1: "CC-BY-4.0" }],
      share: [
        { "data/ages.csv": true, "data/codes.txt": false },
        { "data/ages.csv": false, "data/codes.txt": false },
        { "data/ages.csv": false },
      ],
    }[setting];
    files.fill(setting, first as never);
    void files.write(setting);
    files.fill(setting, then as never);
    await writes(WRITTEN, planned());
    expect(files.state.last).toEqual({ of: setting, kind: "written" });
    expect(files.state.drafts[setting]).toEqual(left);
  },
);

test("what was written stays in its field until the project can be read again", async () => {
  const { open, files, writes, ends } = await read();
  files.fill("request", "Ask B.");
  void files.write("request");
  await writes(WRITTEN, { kind: "late" });
  expect(files.state.last).toEqual({ of: "request", kind: "written" });
  expect(files.state.drafts.request).toBe("Ask B.");
  await open.becomes({ changes: 1 });
  await ends(says(planned({ request: "Ask B." })));
  expect(files.state.drafts.request).toBeNull();
  expect(files.state.last).toEqual({ of: "request", kind: "written" });
});

test.each(["late", "lost", "stopped"] as const)(
  "where the engine was %s, nobody says whether it was written",
  async (kind) => {
    const { files, writes } = await read();
    files.fill("request", "Ask B.");
    void files.write("request");
    await writes({ kind }, planned());
    expect(files.state.last).toMatchObject({ of: "request", kind: "no-answer" });
    expect(files.state.drafts.request).toBe("Ask B.");
  },
);

test("it is no longer said to be written once the project says another thing", async () => {
  const { open, files, writes, ends } = await read();
  files.fill("request", "Ask B.");
  void files.write("request");
  await writes(WRITTEN, planned({ request: "Ask B." }));
  await open.becomes({ changes: 1 });
  await ends(says(planned({ request: "Ask B.", doi: "10.1/x" })));
  expect(files.state.last).toEqual({ of: "request", kind: "written" });
  await open.becomes({ changes: 2 });
  await ends(says(planned({ request: "Ask C." })));
  expect(files.state.last).toBeNull();
});

test("one is written at a time, and what is not written yet outlives the page", async () => {
  const { jobs, open, files, writes, leave } = await read();
  files.fill("request", "Ask B.");
  files.fill("doi", "10.1/x");
  void files.write("request");
  void files.write("doi");
  expect(jobs).toHaveLength(2);
  await writes(WRITTEN, planned({ request: "Ask B." }));
  leave();
  files.enter(open);
  expect(files.state).toMatchObject({ last: null, drafts: { doi: "10.1/x", request: null } });
});

test("none of the three with words is empty while one of its fields has any", async () => {
  const { files } = await read();
  const empty = (one: Setting) => isEmpty(one, told(files), files.state.drafts);
  expect(["share", "request", "licence", "doi"].map((one) => empty(one as Setting))).toEqual([
    ...[false, false, false, true],
  ]);
  files.fill("request", " \n");
  files.fill("licence", { 0: "", 1: "CC0-1.0" });
  files.fill("share", { "data/codes.txt": false });
  expect([empty("request"), empty("licence"), empty("share")]).toEqual([true, false, false]);
});

test("the same as the project says is not something that waits to be written", async () => {
  const { files } = await read();
  files.fill("share", { "data/codes.txt": true });
  files.fill("licence", { 0: "MIT", 1: "" });
  files.fill("request", "Ask the register.");
  for (const one of ["share", "licence", "request", "doi"] as const) {
    expect(typed(files, one)).toBe(false);
  }
});

/** The same page, with what the file is made with. */
async function making() {
  const page = await read();
  const desk = new Desk(page.turns);
  const run = () => desk.of(MAKES as Command).run;
  return {
    ...page,
    ...{ desk, run },
    make: (saved: number | null = null) => page.files.make(desk, MAKES as Command, saved),
    stands: () => standingOf(page.files.state, run()),
  };
}

test("the file is made with its checks, and stands until the project changes", async () => {
  const { asked, files, open, make, ends, stands } = await making();
  void make();
  await settled();
  expect(asked().at(-1)).toEqual(MAKE);
  expect(stands()).toEqual({ kind: "making" });
  await ends(says(made()));
  expect(stands()).toEqual({ kind: "made" });
  await open.becomes({ changing: true, changes: 1 });
  expect(stands()).toEqual({ kind: "old" });
  await open.becomes({ changing: false, changes: 2 });
  expect(stands()).toEqual({ kind: "old" });
  // One that is made anew is of the project as it is then.
  await ends(says(planned()));
  void make();
  await settled();
  await ends(says(made()));
  expect(stands()).toEqual({ kind: "made" });
  expect(files.state.since).toBe("same");
});

test("a change while it is made, or while the person is on another page, is not missed", async () => {
  const one = await making();
  void one.make();
  await settled();
  await one.open.becomes({ changes: 1 });
  // What the file would hold is read again meanwhile.
  one.jobs.find(({ job }) => job.values.dry_run === undefined)?.end(says(made()));
  await settled();
  expect(one.run()).toMatchObject({ kind: "ended" });
  expect(one.stands()).toEqual({ kind: "old" });
  const other = await making();
  void other.make();
  await settled();
  await other.ends(says(made()));
  other.leave();
  await other.open.becomes({ changes: 1 });
  expect(other.stands()).toEqual({ kind: "old" });
});

test("of a project that was left, or is not watched, nobody knows whether it changed since", async () => {
  const left = await making();
  void left.make();
  await settled();
  await left.ends(says(made()));
  await left.open.becomes({ folder: null, changes: 0 });
  // The same counter begins again with the next project.
  await left.open.becomes({ folder: ROOT, changes: 0 });
  expect(left.stands()).toEqual({ kind: "unsure" });
  const unwatched = await making();
  await unwatched.open.becomes({ unwatched: "it is on another computer" });
  void unwatched.make();
  await settled();
  await unwatched.ends(says(made()));
  expect(unwatched.stands()).toEqual({ kind: "unsure" });
});

test("what was just saved is heard of before the file is made, and does not make it old", async () => {
  const { asked, open, files, make, ends, stands } = await making();
  void make(0);
  await settled();
  expect(asked()).toHaveLength(1);
  expect(files.state.isWaiting).toBe(true);
  // A second press starts no second one.
  void make(0);
  await open.becomes({ changing: true, changes: 1 });
  expect(asked()).toHaveLength(1);
  await open.becomes({ changing: false, changes: 2 });
  expect(files.state.isWaiting).toBe(false);
  expect(asked().filter((job) => job.values.dry_run === undefined)).toEqual([MAKE]);
  await ends(says(made()));
  expect(stands()).toEqual({ kind: "made" });
});

test("a folder that says nothing is not waited for without end", async () => {
  const { asked, make } = await making();
  vi.useFakeTimers();
  void make(0);
  await vi.advanceTimersByTimeAsync(9_000);
  expect(asked()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(asked().at(-1)).toEqual(MAKE);
});

test("a second press while the folder is waited for makes no second file", async () => {
  const { asked, jobs, make } = await making();
  vi.useFakeTimers();
  void make(0);
  await vi.advanceTimersByTimeAsync(5_000);
  void make(0);
  await vi.advanceTimersByTimeAsync(5_500);
  jobs.at(-1)?.end(says(made()));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(asked()).toEqual([PLAN, MAKE]);
});

test.each<[string, Outcome, object]>([
  ["not to be deposited", says(made({ checked: false })), { kind: "held" }],
  [
    "with something that is to fix",
    says(made({ ok: false, findings: [NO_REQUEST] })),
    { kind: "held" },
  ],
  ["of which nothing can be read", done({ written: true }), { kind: "unread" }],
  ["that was cut short", { kind: "lost" }, { kind: "part" }],
  ["that was stopped", { kind: "stopped" }, { kind: "part" }],
  ["that was stopped before it began", { kind: "stopped", isUnbegun: true }, { kind: "ready" }],
  [
    "that another job kept from starting",
    { kind: "busy", command: "build", isElsewhere: true },
    { kind: "ready" },
  ],
  ["that was not made", says(held(NO_REQUEST)), { kind: "ready" }],
])("a file %s is not said to be made", async (_, how, expected) => {
  const { make, ends, stands } = await making();
  void make();
  await settled();
  await ends(how);
  expect(stands()).toEqual(expected);
});

test("the line needs an engine that says what it would hold and writes all four", () => {
  const without = (name: string, change: (one: Command) => object) => ({
    ...ABLE,
    commands: ABLE.commands.map((one) =>
      one.name === name ? { ...one, ...change(one as unknown as Command) } : one,
    ),
  });
  const able = (document: object) => commandsFor(document as never);
  expect(able(ABLE)).toEqual({ make: MAKES, set: SETS });
  expect(
    able({ ...ABLE, commands: ABLE.commands.filter(({ name }) => name !== "set") }),
  ).toBeNull();
  const { dry_run: _, ...others } = MAKES.arguments.properties as Record<string, unknown>;
  const unplanned = { arguments: { ...MAKES.arguments, properties: others } };
  expect(able(without("package", () => unplanned))).toBeNull();
  const three = { key: { enum: ["package.share", "package.licence", "package.doi"] } };
  const partly = { arguments: { ...SETS.arguments, properties: three } };
  expect(able(without("set", () => partly))).toBeNull();
});
