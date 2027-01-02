// The folder of a paper that a journal sent, against the pinned engine: an invented paper is kept,
// audited, compared with its revised version and deleted, as the page has it done. What the page and the
// shell know of the engine by name is there.

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { Audit, asked, filesOf, parted } from "../../src/audit/audit.ts";
import { type Held, isRevised } from "../../src/audit/held.ts";
import { askedAgain, partsOf } from "../../src/audit/revision.ts";
import { TheirFolder } from "../../src/audit/their-folder.ts";
import { Desk } from "../../src/commands/desk.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Recent } from "../../src/project/recent.ts";
import { Turns } from "../../src/project/turns.ts";
import { FILES } from "../support/shell.ts";

const paper = (others: number, says: string) => `# Abstract

Of 120 participants, 45 fell.

# Results

Of 120 participants, 45 fell (Table 1).

Table 1. Falls by arm.

| Arm | Falls |
|---|---|
| Treated | 20 |
| Others | ${others} |

# Discussion

${says}
`;
const home = mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-"));
const at = (...names: string[]) => join(home, ...names);
let engine: PinnedEngine;
let commands: Record<string, Command>;

beforeAll(async () => {
  mkdirSync(at("sent"));
  writeFileSync(at("sent", "論文.md"), paper(24, "The treatment prevents falls in everyone."));
  writeFileSync(at("sent", "v2.md"), paper(25, "Falls were counted at each visit by one nurse."));
  writeFileSync(
    at("sent", "letter.md"),
    'We now write "Falls were counted at each visit by one nurse".\n',
  );
  const mine = "1. Table 1: the rows do not add up to the total.\n\n2. The paper is long.\n";
  writeFileSync(at("sent", "mine.txt"), mine);
  engine = startPinnedEngine();
  const all = (await engine.client.capabilities()) as Capabilities;
  commands = Object.fromEntries(all.commands.map((one) => [one.name, one]));
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});
const named = (name: string) => commands[name] as Command;

/** The page's own parts, over the engine, with the shell's in the test's own words. */
function page(place: string) {
  const desk = new Desk(engine.client);
  const kept = { read: async () => [], write: vi.fn(async () => {}) };
  // As src-tauri/src/audit_files.rs does.
  const OURS = "manuscript-guard-audit-";
  const noted = new Map<string, string>();
  let last = "";
  const inOurs = (folder: string) =>
    readdirSync(folder)
      .filter((one) => one.startsWith(OURS))
      .flatMap((one) => readdirSync(join(folder, one)).map((file) => `${one}/${file}`));
  const ours = (folder: string) =>
    inOurs(folder).filter((one) => {
      const file = join(folder, one);
      return noted.get(file) === readFileSync(file, "base64");
    });
  const theirs = new TheirFolder(
    new Turns(engine.client),
    {
      ...{ marked: async () => null, copied: async () => false },
      ours: async (folder) => ours(folder),
    },
    new Recent(kept),
  );
  const files = {
    ...FILES,
    make: async (folder: string | null) => {
      const own = mkdtempSync(join(folder ?? place, OURS));
      last = own;
      const into = (name: string) => join(own, name);
      return {
        ...{ report: into("audit.pdf"), commented: into("audit.docx") },
        ...{ cited: into("audit.html"), draft: into("draft.docx") },
      };
    },
    note: vi.fn(async () => {
      for (const one of readdirSync(last)) {
        noted.set(join(last, one), readFileSync(join(last, one), "base64"));
      }
    }),
    drop: vi.fn(async (folder: string) => {
      for (const one of ours(folder)) rmSync(join(folder, one));
      for (const one of readdirSync(folder).filter((name) => name.startsWith(OURS))) {
        if (readdirSync(join(folder, one)).length === 0) rmdirSync(join(folder, one));
      }
    }),
  };
  return { desk, theirs, files, kept, audit: new Audit(desk, files, theirs) };
}
type Page = ReturnType<typeof page>;
const heldBy = ({ theirs }: Page): Held => {
  const { held, failed } = theirs.state;
  if (!held) throw new Error(`no folder is open: ${JSON.stringify(failed)}`);
  return held;
};

/** The page once the invented paper is kept, in a place of this test's own. The engine takes one job of a
 * place at a time, so each has another. */
async function keeping(name: string): Promise<Page & { folder: string; place: string }> {
  const place = at(name);
  mkdirSync(place);
  const all = page(place);
  all.desk.fill(named("audit"), "paper", [at("sent", "論文.md")]);
  await all.audit.keep(named("audit"), join(place, "review"));
  return { ...all, place, folder: heldBy(all).folder };
}

/** Runs what the page would, once it has ended. */
async function read({ desk, audit, theirs }: Page, name: "audit" | "compare") {
  const command = named(name);
  const held = heldBy({ theirs } as Page);
  const { audit: wanted } =
    name === "audit"
      ? asked(command, desk, { whose: "theirs", held, cites: false })
      : askedAgain(command, desk, held);
  if (!wanted) throw new Error("the form does not stand");
  const { promise, resolve } = Promise.withResolvers<void>();
  desk.subscribe(() => desk.of(command).run?.kind === "ended" && resolve());
  await audit.start(command, wanted);
  await promise;
  const { run } = desk.of(command);
  if (run?.kind !== "ended") throw new Error("it has not ended");
  return run;
}

test.concurrent("a paper is kept in a folder of its own, under the mark that the shell looks for", async () => {
  const all = await keeping("kept");
  const { versions, since, unread, gone, started } = heldBy(all);
  expect(versions).toEqual([{ files: ["version-1/論文.md"] }]);
  expect(since).toMatch(/^\d{4}-\d\d-\d\d$/);
  expect({ unread, gone, other: heldBy(all).other }).toEqual({
    ...{ unread: null, gone: [], other: [] },
  });
  expect(started?.repository).toBeNull();
  expect(started?.claude_code_rules.length).toBeGreaterThan(0);
  // What was chosen is still where it was, and the page says so.
  expect(all.theirs.state.copied).toEqual([at("sent", "論文.md")]);
  expect(existsSync(at("sent", "論文.md"))).toBe(true);
  const shell = readFileSync(join(import.meta.dirname, "../../src-tauri/src/theirs.rs"), "utf-8");
  const mark = /MARK: &str = "([^"]+)"/.exec(shell)?.[1] ?? "none";
  expect(readdirSync(all.folder).sort()).toEqual(expect.arrayContaining([mark, "version-1"]));
  // The form is for this paper, and it can be opened again from the list.
  expect(all.desk.of(named("audit")).entries.paper ?? []).toEqual([]);
  await vi.waitFor(() => expect(all.kept.write).toHaveBeenLastCalledWith([all.folder]));
});

test.concurrent("it is audited where it is kept, with its files in that folder and nowhere else", async () => {
  const all = await keeping("audited");
  const run = await read(all, "audit");
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
  // The rows of its table add up to 44, and not to the 45 of its text.
  expect(run.report?.findings.length).toBeGreaterThan(0);
  expect(filesOf(run)).toEqual({ written: ["report", "draft"], missing: [] });
  expect(readdirSync(all.place)).toEqual(["review"]);
  await all.theirs.look();
  // The app's own are not the person's to look after.
  expect(heldBy(all).other).toEqual([]);
});

test.concurrent("the start of a report that the person wrote in is theirs, and goes only with the paper", async () => {
  const all = await keeping("written");
  await read(all, "audit");
  const [own] = readdirSync(all.folder).filter((one) => one.startsWith("manuscript-guard-audit-"));
  const draft = `${own}/draft.docx`;
  // No person is as fast as a test.
  await vi.waitFor(() => expect(all.files.note).toHaveBeenCalled());
  writeFileSync(join(all.folder, draft), "What I make of it.");
  await all.audit.askToDelete();
  const files = all.theirs.state.asks?.files.map((one) => one.path) ?? [];
  // Of the app's own, that alone is left, under the name that the shell gives it too.
  expect(files.filter((one) => one.startsWith("manuscript-guard-audit-"))).toEqual([draft]);
  await all.audit.answer(named("audit"), false);
  expect(readFileSync(join(all.folder, draft), "utf-8")).toBe("What I make of it.");
  // The page reads the folder again by itself. This waits for that, and asks the same.
  await all.theirs.look();
  expect(heldBy(all).other).toEqual([draft]);
});

test.concurrent("each argument of the audit is asked for or given once, where the engine finds the paper", async () => {
  const all = await keeping("arguments");
  const said = { whose: "theirs", held: heldBy(all), cites: false } as const;
  const { first, others } = parted(named("audit"), said);
  const asks = [...first, ...others].map((one) => one.name);
  expect(asks).not.toContain("paper");
  expect(new Set(asks).size).toBe(asks.length);
  const every = fieldsOf(named("audit")).map((one) => one.name);
  expect(every).toEqual(expect.arrayContaining(asks));
});

test.concurrent("the revised version is set beside the one before it, and nothing is named again", async () => {
  const all = await keeping("revised");
  expect(isRevised(heldBy(all))).toBe(false);
  all.theirs.fillAdding({
    version: at("sent", "v2.md"),
    letter: at("sent", "letter.md"),
    comments: at("sent", "mine.txt"),
  });
  expect(await all.theirs.add()).toBe(true);
  expect(heldBy(all).versions).toEqual([
    { files: ["version-1/論文.md"], comments: expect.stringMatching(/mine\.txt$/) },
    { files: ["version-2/v2.md"], letter: expect.stringMatching(/letter\.md$/) },
  ]);
  expect(all.theirs.state.copied.map((one) => basename(one)).sort()).toEqual(
    ["letter.md", "mine.txt", "v2.md", "論文.md"].sort(),
  );
  // What making the folder left to the person is still said.
  expect(heldBy(all).started).toBeDefined();
  expect(isRevised(heldBy(all))).toBe(true);
  const run = await read(all, "compare");
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
  if (!run.report) throw new Error("it has no report");
  const says = partsOf(run.report).flatMap(({ found }) => found.map((one) => one.message));
  expect(says.join("\n")).toMatch(/comment 1: it names Table 1/);
  expect(says.join("\n")).toMatch(/new as quoted/);
  expect(says.join("\n")).toMatch(/'24' in v1, '25' in v2/);
  expect(filesOf(run)).toEqual({ written: ["draft"], missing: [] });
  // The newest one can be read by itself too.
  const alone = await read(all, "audit");
  expect(alone.report?.findings.length).toBeGreaterThan(0);
});

test.concurrent("of a folder whose list cannot be read the paper is named by hand", async () => {
  const all = await keeping("unread");
  const [mark] = readdirSync(all.folder).filter((one) => one.endsWith(".yaml"));
  writeFileSync(join(all.folder, mark as string), "versions: [\n");
  expect(await all.theirs.open(all.folder)).toBe(true);
  const held = heldBy(all);
  expect(held.versions).toBeNull();
  expect(held.unread).toBeTruthy();
  const said = { whose: "theirs", held, cites: false } as const;
  expect(parted(named("audit"), said).first.map((one) => one.name)).toContain("paper");
  expect(asked(named("audit"), all.desk, said).wrong).toHaveProperty("paper");
  all.desk.fill(named("audit"), "paper", [join(all.folder, "version-1", "論文.md")]);
  const run = await read(all, "audit");
  expect(run.outcome).toMatchObject({ kind: "done", exit: 0 });
});

test.concurrent("what the engine refuses to keep is said in its own words, and nothing is made", async () => {
  const all = await keeping("full");
  await all.audit.leave(named("audit"));
  all.desk.fill(named("audit"), "paper", [at("sent", "v2.md")]);
  await all.audit.keep(named("audit"), all.folder);
  expect(all.theirs.state).toMatchObject({ held: null, failed: { what: "keeping" } });
  expect(all.theirs.state.failed?.said).not.toBe("");
  // The paper is still named, for another place.
  expect(all.desk.of(named("audit")).entries.paper).toEqual([at("sent", "v2.md")]);
});

test.concurrent("once the review is sent, all of it goes on a yes to the whole list, after an audit too", async () => {
  const all = await keeping("deleted");
  await read(all, "audit");
  writeFileSync(join(all.folder, "my notes.txt"), "The person's own.");
  await all.audit.askToDelete();
  const { asks } = all.theirs.state;
  const files = asks?.files.map((one) => one.path) ?? [];
  expect(files).toEqual(expect.arrayContaining(["my notes.txt", "version-1/論文.md"]));
  // The app took its own away first: they are no files of the person's.
  expect(files.some((one) => one.startsWith("manuscript-guard-audit-"))).toBe(false);
  expect(existsSync(all.folder)).toBe(true);
  await all.audit.answer(named("audit"), true);
  expect(all.theirs.state).toMatchObject({ held: null, failed: null, went: { deleted: true } });
  expect(existsSync(all.folder)).toBe(false);
  expect(all.audit.last(named("audit"))).toBeNull();
  expect(all.desk.of(named("audit"))).toMatchObject({ run: null });
  await vi.waitFor(() => expect(all.kept.write).toHaveBeenLastCalledWith([]));
});

test.concurrent("a no deletes nothing", async () => {
  const all = await keeping("no");
  await all.audit.askToDelete();
  await all.audit.answer(named("audit"), false);
  expect(all.theirs.state).toMatchObject({ asks: null, went: null });
  expect(heldBy(all).folder).toBe(all.folder);
  expect(existsSync(join(all.folder, "version-1", "論文.md"))).toBe(true);
});

test.concurrent("what came to the folder after the person was asked is asked about, and not deleted", async () => {
  const all = await keeping("changed");
  await all.audit.askToDelete();
  writeFileSync(join(all.folder, "since.txt"), "Written while the question was there.");
  await all.audit.answer(named("audit"), true);
  expect(all.theirs.state).toMatchObject({ again: "changed", failed: null });
  expect(all.theirs.state.asks?.files.map((one) => one.path)).toContain("since.txt");
  expect(existsSync(join(all.folder, "since.txt"))).toBe(true);
  await all.audit.answer(named("audit"), true);
  expect(existsSync(all.folder)).toBe(false);
});

/** Python with this in hand, until the test lets go. */
async function holding(program: string, ...args: string[]) {
  const python = startPython(["-c", `${program}\nprint("held", flush=True)\ninput()`, ...args]);
  const errors = text(python.stderr);
  await new Promise<void>((held, not) => {
    python.stdout.once("data", () => held());
    python.once("exit", async () => not(new Error(await errors)));
  });
  return () =>
    new Promise<void>((done) => {
      python.once("exit", () => done());
      python.stdin.end("\n");
    });
}

/** Only Windows keeps a file or a folder that another program has in hand from being deleted. Elsewhere
 * it goes at once, and there is nothing to say. */
const onWindows = process.platform === "win32" ? test.concurrent : test.skip;

onWindows("a file another program has open is named, and goes once that lets it go", async () => {
  const all = await keeping("in use");
  const file = join(all.folder, "version-1", "論文.md");
  const letGo = await holding("import sys\nkept = open(sys.argv[1])", file);
  await all.audit.askToDelete();
  await all.audit.answer(named("audit"), true);
  const { went, held } = all.theirs.state;
  expect(went?.deleted).toBe(false);
  expect(went?.left.map((one) => one.path)).toContain("version-1/論文.md");
  expect(went?.left[0]?.why).not.toBe("");
  // It is still marked, and still open in the app.
  expect(held?.folder).toBe(all.folder);
  await letGo();
  await all.audit.askToDelete();
  expect(all.theirs.state.went).toBeNull();
  await all.audit.answer(named("audit"), true);
  expect(existsSync(all.folder)).toBe(false);
});

onWindows(
  "a folder that another program is in stays, empty, and the paper is gone all the same",
  async () => {
    const all = await keeping("entered");
    const letGo = await holding("import os, sys\nos.chdir(sys.argv[1])", all.folder);
    await all.audit.askToDelete();
    await all.audit.answer(named("audit"), true);
    expect(all.theirs.state).toMatchObject({ held: null, went: { deleted: false } });
    expect(all.theirs.state.went?.left.map((one) => one.path)).toEqual(["."]);
    expect(readdirSync(all.folder)).toEqual([]);
    await letGo();
  },
);
