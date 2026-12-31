import { describe, expect, test, vi } from "vitest";
import type { Desk, Run } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { readReport } from "../../src/findings/findings.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import { insteadOf, make, paperOf, standing, wentHow } from "../../src/send/pack.ts";
import { KINDS, readPacked } from "../../src/send/told.ts";
import {
  CAPABLE,
  FILES,
  FINDING,
  PACK,
  PAPER,
  packed,
  REFUSED,
  ROOT,
  STALE,
  said,
  stopped,
} from "../support/send.ts";

const SUBMIT = CAPABLE.commands.find((one) => one.name === "submit") as Command;
const LIVE = { json: true };
const PLAIN = { json: true, offline: true };

const start = { folder: ROOT, more: PLAIN, printed: "", cut: false };
const step = (name: string) => ({ step: name, done: 0, total: 0 });
const ended = (outcome: Outcome, at: string | null, more: Run["more"] = PLAIN): Run => ({
  ...start,
  ...{ kind: "ended", outcome, before: null, more, step: at === null ? null : step(at) },
  report: outcome.kind === "done" ? readReport(outcome.json) : null,
});
/** What refuses a pack does so before its folder is touched, but for what goes wrong as it is filled. */
const done = (json: object, exit = 0, more: Run["more"] = PLAIN, at?: string) =>
  ended(
    { kind: "done", exit, line: [], json } as Outcome,
    at ?? ((json as { pack?: object | null }).pack ? "pack" : "check"),
    more,
  );
const cut = (at: string | null) => ended({ kind: "stopped" }, at);

/** The project as a look at it left it, with what that found. */
const looked = (findings: object[] = [], otherwise: Partial<ProjectState> = {}): ProjectState => ({
  ...CLOSED,
  folder: ROOT,
  report: readReport({ ok: true, stage: "drafting", findings }),
  ...otherwise,
});
const OLD = { old: { next: true, check: true } };

describe("what the engine says of a pack", () => {
  test("its files are read with what each is, the paper first and the list of them last", () => {
    const told = readPacked(said({ pack: { folder: PACK, checked: true, files: FILES } }));
    expect(told?.pack).toMatchObject({ folder: PACK, isChecked: true });
    expect(told?.pack?.files.map((one) => one.name)).toEqual([
      ...["manuscript.docx", "supplementary.docx", "title-page.md", "credit-statement.md"],
      ...["declarations.md", "figures/ages.png", "figures/flow.png", "MANIFEST.yaml"],
    ]);
  });

  test("a file the app has no word for is not left out", () => {
    const files = [packed("new.xml", "a kind of a later engine"), ...FILES];
    const told = readPacked(said({ pack: { folder: PACK, checked: true, files } }));
    expect(told?.pack?.files).toHaveLength(FILES.length + 1);
    expect(told?.pack?.files.at(-1)).toMatchObject({ name: "new.xml", kind: null });
  });

  test("what is not in it, and what is still to do, is read in the engine's words, each once", () => {
    const twice = { code: "approval", says: "Ada has not approved it" };
    const told = readPacked(
      said({
        not_packed: [{ kind: "abstract", says: "abstract.txt is not written: it has a formula" }],
        before_sending: [twice, twice, { code: "covering-letter", says: "Still to write." }],
      }),
    );
    expect(told?.absent).toEqual(["abstract.txt is not written: it has a formula"]);
    expect(told?.before).toEqual(["Ada has not approved it", "Still to write."]);
  });

  test.each([
    ["no object", null],
    ["a pack with no list of files", said({ pack: { folder: PACK, checked: true } })],
    ["an empty pack", said({ pack: { folder: PACK, checked: true, files: [] } })],
    ["a file with no name", said({ pack: { folder: PACK, checked: true, files: [{}] } })],
    [
      "a pack that does not say whether it was checked",
      said({ pack: { folder: PACK, files: FILES } }),
    ],
    ["something left out with no reason", said({ not_packed: [{ kind: "abstract" }] })],
    ["something to do that is not said", said({ before_sending: [{ code: "approval" }] })],
    ["neither a pack nor why there is none", said({ pack: null })],
    ["an error with no words", said({ pack: null, error: { code: "build", instead: [] } })],
    ["an earlier pack that is nowhere", said({ earlier_pack: 3 })],
    ["the reason for plain citations as a number", said({ mode_why: 3 })],
    ["a copy that is nowhere", said({ kept: [{}] })],
  ])("%s is not read in part", (_, json) => {
    expect(readPacked(json)).toBeNull();
  });
});

describe("how it went", () => {
  test("one that is made, and one that is made and is not to be sent", () => {
    expect(wentHow(done(said()))).toBe("made");
    const unchecked = said({ pack: { folder: PACK, checked: false, files: FILES } });
    expect(wentHow(done(unchecked))).toBe("held");
    const error = { code: "unexpected", says: "the engine failed", instead: [] };
    expect(wentHow(done(said({ ok: false, error }), 1))).toBe("held");
  });

  test("the exit status alone makes no pack a good one", () => {
    // It ended with an error, and says none.
    expect(wentHow(done(said({ ok: false }), 1))).toBe("held");
  });

  test("none, one that cannot be read, and one that did not end", () => {
    expect(wentHow(done(REFUSED, 1))).toBe("not");
    expect(wentHow(done({ ok: true }))).toBe("unread");
    // What its checks found is part of what it says.
    expect(wentHow(done(said({ findings: [{}] })))).toBe("unread");
    expect(wentHow(cut("write"))).toBeNull();
    expect(
      wentHow({ ...start, kind: "running", step: null, stopping: false, waitsFor: null }),
    ).toBeNull();
  });
});

describe("what can be done instead", () => {
  const says = "`--offline` formats citations from references.bib instead.";
  const zotero = stopped("zotero-not-ready", "Zotero is not running.", [
    { says, values: { offline: true } },
  ]);

  test("the citations as plain text, where Zotero is not ready", () => {
    expect(insteadOf(done(zotero, 2, LIVE))).toEqual([says]);
  });

  test("a pack whose checks failed is never offered", () => {
    expect(insteadOf(done(REFUSED, 1))).toEqual([]);
  });
});

test("the folder is shown by the paper in it, and by no file of a folder below", () => {
  const files = (all: object[]) =>
    readPacked(said({ pack: { folder: PACK, checked: true, files: all } }))?.pack ?? null;
  expect(paperOf(files(FILES))).toBe(PAPER);
  const pdf = packed("manuscript.pdf", "manuscript");
  expect(paperOf(files([packed("latex/fig.pdf", "latex-source"), pdf]))).toBe(pdf.path);
  expect(paperOf(files([packed("MANIFEST.yaml", "manifest")]))).toBeNull();
  expect(paperOf(files([packed("figure.pdf", "figure")]))).toBeNull();
  expect(paperOf(files([packed("latex/manuscript.pdf", "manuscript")]))).toBeNull();
});

describe("where the line of the pack stands", () => {
  const running: Run = { ...start, kind: "running", step: null, stopping: false, waitsFor: null };

  test("nobody made one here, and the engine finds none of an earlier version: it is not known", () => {
    expect(standing(null, looked())).toEqual({ kind: "unknown" });
    expect(standing(null, { ...CLOSED, folder: ROOT })).toEqual({ kind: "unknown" });
  });

  test("one of an earlier version is said so in the engine's words, whoever made it", () => {
    const stale = { kind: "old", says: STALE.message, hint: STALE.hint, folder: PACK };
    expect(standing(null, looked([STALE]))).toEqual(stale);
    expect(standing(done(said()), looked([STALE]))).toEqual(stale);
    // What was found stays so while the app looks again.
    expect(standing(null, looked([STALE], OLD))).toEqual(stale);
  });

  test("it is being made", () => {
    expect(standing(running, looked([STALE]))).toEqual({ kind: "making" });
  });

  test("one that was made is done once a check made after it has nothing against it", () => {
    expect(standing(done(said()), looked())).toEqual({ kind: "done" });
  });

  test("what was found before it was made is not said of it", () => {
    expect(standing(done(said()), looked([STALE], OLD))).toEqual({ kind: "looking" });
    expect(standing(done(said()), looked([], OLD))).toEqual({ kind: "looking" });
    expect(standing(done(said()), looked([], { report: null }))).toEqual({ kind: "looking" });
  });

  test("a check that could not be made leaves it unsure", () => {
    const outcome = { kind: "late" } as Outcome;
    const failed = { command: "check", outcome, printed: "" } as const;
    expect(standing(done(said()), looked([], { ...OLD, failed }))).toEqual({ kind: "unsure" });
  });

  test("one that is not to be sent is never done", () => {
    const unchecked = said({ pack: { folder: PACK, checked: false, files: FILES } });
    expect(standing(done(unchecked), looked())).toEqual({ kind: "held" });
  });

  test("none was made: there is none, or the one of before is still there", () => {
    expect(standing(done(REFUSED, 1), looked())).toEqual({ kind: "none" });
    const kept = { ...REFUSED, earlier_pack: PACK };
    expect(standing(done(kept, 1), looked())).toEqual({ kind: "kept", folder: PACK });
    expect(standing(done(kept, 1), looked([STALE]))).toMatchObject({ kind: "old" });
    // The paper was then put back as it was in the pack: the last check counts, and not this run.
    const found = { ...kept, findings: [FINDING, STALE] };
    expect(standing(done(found, 1), looked())).toMatchObject({ kind: "kept" });
  });

  test("a project that could not be read says nothing of its packs", () => {
    const unread = stopped("project", "paper.yaml cannot be read", [], { stage: null });
    expect(standing(done(unread, 2), looked())).toEqual({ kind: "unknown" });
  });

  test("one that was cut short as its folder was filled is part of a pack", () => {
    expect(standing(cut("pack"), looked())).toEqual({ kind: "part" });
    expect(standing(cut(null), looked())).toEqual({ kind: "unknown" });
    // Before that the folder is as it was.
    expect(standing(cut("write"), looked())).toEqual({ kind: "unknown" });
    expect(standing(cut("write"), looked([STALE]))).toMatchObject({ kind: "old" });
  });

  test("one that failed as its folder was filled is part of a pack, whatever was there before", () => {
    // The engine takes the folder of the one before away first, and tells the error to its end.
    for (const earlier_pack of [PACK, null]) {
      const failed = stopped("unexpected", "PermissionError: it is in use", [], { earlier_pack });
      const run = done(failed, 2, PLAIN, "pack");
      expect(wentHow(run)).toBe("not");
      expect(standing(run, looked())).toEqual({ kind: "part" });
      expect(standing(done(failed, 2, PLAIN, "write"), looked()).kind).not.toBe("part");
    }
  });

  test("an answer the app cannot read is not taken for a pack", () => {
    expect(standing(done({ ok: true }), looked())).toEqual({ kind: "unread" });
  });
});

describe("the pack is asked for", () => {
  const desk = (run: Run | null) => ({
    run: vi.fn(async () => {}),
    of: () => ({ entries: {}, run }),
  });
  const asked = async (run: Run | null, live: boolean) => {
    const on = desk(run);
    const project = { built: vi.fn() };
    await make(on as unknown as Desk, project, SUBMIT, ROOT, live);
    return { on, project };
  };

  test("with the citations as plain text, or linked to Zotero, and never without its checks", async () => {
    const plain = await asked(done(said()), false);
    expect(plain.on.run).toHaveBeenCalledExactlyOnceWith(SUBMIT, {
      ...{ folder: ROOT, values: {}, more: PLAIN },
    });
    const live = await asked(done(said()), true);
    expect(live.on.run).toHaveBeenCalledExactlyOnceWith(SUBMIT, {
      ...{ folder: ROOT, values: {}, more: LIVE },
    });
  });

  test("the project is looked at again where documents were written, and only then", async () => {
    expect((await asked(done(said()), false)).project.built).toHaveBeenCalledExactlyOnceWith(ROOT);
    expect((await asked(cut("write"), false)).project.built).toHaveBeenCalledOnce();
    expect((await asked(cut("check"), false)).project.built).not.toHaveBeenCalled();
  });
});

test("the words for the kinds are in the order the page has them", () => {
  expect(KINDS[0]).toBe("manuscript");
  expect(KINDS.at(-1)).toBe("manifest");
});
