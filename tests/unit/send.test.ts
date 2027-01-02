import { describe, expect, test, vi } from "vitest";
import type { Desk, Run } from "../../src/commands/desk.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { readReport } from "../../src/findings/findings.ts";
import { Turns } from "../../src/project/turns.ts";
import { insteadOf, make, paperOf, saidOf, standing, those, wentHow } from "../../src/send/pack.ts";
import { KINDS, PackOf, Packs, type There, type ThereState } from "../../src/send/there.ts";
import { readPacked } from "../../src/send/told.ts";
import {
  CAPABLE,
  EARLIER,
  FILES,
  PACK,
  PAPER,
  put,
  REFUSED,
  ROOT,
  said,
  stopped,
  TEXT,
  there,
  without,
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

/** What is known of the folder once the engine was asked. */
const found = (told: object | null, otherwise: Partial<ThereState> = {}): ThereState => ({
  ...{ told: told as There | null, failed: null, isHeld: false },
  ...{ isOld: false, doing: null, waitsFor: null },
  ...otherwise,
});

describe("what the engine says of a pack", () => {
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
    [
      "a pack that does not say whether it was checked",
      said({ pack: { folder: PACK, files: FILES } }),
    ],
    ["something left out with no reason", said({ not_packed: [{ kind: "abstract" }] })],
    ["something to do that is not said", said({ before_sending: [{ code: "approval" }] })],
    ["neither a pack nor why there is none", said({ pack: null })],
    ["an error with no words", said({ pack: null, error: { code: "build", instead: [] } })],
    ["an earlier pack that is nowhere", said({ earlier_pack: 3 })],
    ["one that does not say what became of the earlier pack", said({ emptied: null })],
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

  test("none, and what became of the one of before", () => {
    expect(wentHow(done(REFUSED, 1))).toBe("not");
    expect(wentHow(done({ ...REFUSED, earlier_pack: PACK }, 1))).toBe("kept");
    const emptied = stopped("pack", "the title page cannot be written", [], { emptied: true });
    expect(wentHow(done(emptied, 2))).toBe("gone");
  });

  test("one that cannot be read, and one that did not end", () => {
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

test("the folder is shown by the paper in it, and by no file of a folder below or one that is gone", () => {
  const files = (all: object[]) => (there({ files: all }) as There).pack;
  expect(paperOf(files(FILES))).toBe(PAPER);
  const pdf = put("manuscript.pdf", "manuscript");
  expect(paperOf(files([put("latex/fig.pdf", "latex-source"), pdf]))).toBe(pdf.path);
  expect(paperOf(files([put("MANIFEST.yaml", "manifest")]))).toBeNull();
  expect(paperOf(files([put("figure.pdf", "figure")]))).toBeNull();
  expect(paperOf(files([put("latex/manuscript.pdf", "manuscript")]))).toBeNull();
  expect(paperOf(files([put("manuscript.docx", "manuscript", "missing")]))).toBeNull();
  expect(paperOf(files([put("manuscript.docx", "manuscript", "changed")]))).toBe(PAPER);
  // One that was given to the engine keeps its own name, and a pack of before says no kinds.
  const given = put("paper-ada.docx", "manuscript");
  expect(paperOf(files([given, put("supplementary.docx", "supplement")]))).toBe(given.path);
  expect(paperOf(files([put("manuscript.docx", null)]))).toBe(PAPER);
  expect(paperOf(files([put("paper.docx", null)]))).toBeNull();
  expect(paperOf(files([put("paper.tex", "manuscript")]))).toBeNull();
  expect(paperOf(null)).toBeNull();
});

test("what became of the files is told by name", () => {
  const pack = there({
    files: [
      put("manuscript.docx", "manuscript", "changed"),
      put("title-page.md", "title-page", "missing"),
      put("MANIFEST.yaml", "manifest"),
    ],
  }) as There;
  expect(pack.pack && those(pack.pack, "changed")).toEqual(["manuscript.docx"]);
  expect(pack.pack && those(pack.pack, "missing")).toEqual(["title-page.md"]);
  expect(pack.pack && those(pack.pack, "unreadable")).toEqual([]);
});

describe("where the line of the pack stands", () => {
  const running: Run = { ...start, kind: "running", step: null, stopping: false, waitsFor: null };

  test("it is being made, whatever was there", () => {
    expect(standing(running, found(there()))).toEqual({ kind: "making" });
  });

  test("the engine is asked, and until it answers nothing is said", () => {
    expect(standing(null, found(null))).toEqual({ kind: "looking" });
    expect(standing(done(said()), found(null))).toEqual({ kind: "looking" });
  });

  test("what was said before a file changed, or before the person asked again, is not said on", () => {
    expect(standing(null, found(there(), { isOld: true }))).toEqual({ kind: "looking" });
    expect(standing(null, found(there(), { doing: "reading" }))).toEqual({ kind: "looking" });
  });

  test("one that could not be looked at is not known, whatever was said before", () => {
    const failed = { outcome: { kind: "late" } as Outcome, said: "" };
    expect(standing(done(said()), found(there(), { failed }))).toEqual({ kind: "unsure" });
  });

  test.each(["none", "part", "unread"] as const)("%s, as the engine says it", (state) => {
    expect(standing(null, found(without(state)))).toEqual({ kind: state });
    // What the app remembers of its own last run changes nothing of that.
    expect(standing(done(said()), found(without(state)))).toEqual({ kind: state });
  });

  test("one that passed its checks and is of the paper as it is, is done, whoever made it", () => {
    expect(standing(null, found(there()))).toEqual({ kind: "done" });
    // No new one was made, and the one that is there is as good as it was.
    expect(standing(done(REFUSED, 1), found(there()))).toEqual({ kind: "done" });
  });

  test("one of an earlier version says what has changed", () => {
    expect(standing(null, found(EARLIER))).toEqual({ kind: "old", all: [TEXT] });
  });

  test("one that nobody can compare is not done", () => {
    const untold = there({ version: "unknown", not_compared: ["the values it prints"] });
    expect(standing(null, found(untold))).toEqual({
      ...{ kind: "untold", all: ["the values it prints"] },
    });
    const later = there({ version: "a word of a later engine" });
    expect(standing(null, found(later)).kind).not.toBe("done");
  });

  test("one that is not known to have passed its checks is never done", () => {
    for (const checked of [false, null]) {
      expect(standing(null, found(there({ checked })))).toEqual({ kind: "unchecked" });
    }
    expect(standing(null, found(there({ checked: false, version: "earlier" })))).toEqual({
      kind: "unchecked",
    });
  });

  test("one that a check fails of is not done", () => {
    const one = (severity: string) => ({ code: "main-document-format", severity, message: "no" });
    const of = (severity: string) => found(there({}, { findings: [one(severity)] }));
    expect(standing(null, of("fail"))).toEqual({ kind: "held" });
    expect(standing(null, of("warn"))).toEqual({ kind: "done" });
  });

  test("one that the engine said not to send is not done, though its folder is in order", () => {
    const held = found(there(), { isHeld: true });
    const error = { code: "unexpected", says: "the engine failed", instead: [] };
    expect(standing(done(said({ ok: false, error }), 1), held)).toEqual({ kind: "held" });
    // Nor once another was asked for, and none was made. Why is then said nowhere.
    expect(standing(done(REFUSED, 1), held)).toEqual({ kind: "held-before" });
    expect(standing(null, held)).toEqual({ kind: "held-before" });
    // Where a check fails now, that is said.
    const finding = { code: "main-document-format", severity: "fail", message: "no" };
    const now = found(there({}, { findings: [finding] }), { isHeld: true });
    expect(standing(null, now)).toEqual({ kind: "held" });
  });

  test("one that another program made, after the one not to send was gone, can be done", () => {
    const error = { code: "unexpected", says: "the engine failed", instead: [] };
    expect(standing(done(said({ ok: false, error }), 1), found(there()))).toEqual({ kind: "done" });
  });

  test("the one that the journal has is not one to send, changed or not", () => {
    for (const version of ["current", "earlier"]) {
      const sent = there({ this_submission: false, version, changed: [TEXT] });
      expect(standing(null, found(sent))).toEqual({ kind: "sent" });
    }
  });

  test("one of which files are gone is not done, and one that Word has saved is", () => {
    const files = (since: string) => [
      put("manuscript.docx", "manuscript", since),
      put("MANIFEST.yaml", "manifest"),
    ];
    expect(standing(null, found(there({ files: files("missing") })))).toEqual({
      ...{ kind: "lacking", all: ["manuscript.docx"] },
    });
    expect(standing(null, found(there({ files: files("changed") })))).toEqual({ kind: "done" });
    expect(standing(null, found(there({ files: files("unreadable") })))).toEqual({ kind: "done" });
  });

  test("a pack that is said to be there and not described is not taken for one", () => {
    expect(standing(null, found(there({}, { pack: null })))).toEqual({ kind: "unread" });
  });
});

describe("how the last one went is said beside what is there now", () => {
  test.each([
    ["made", "done", "made"],
    ["made", "looking", "made"],
    ["made", "untold", "made"],
    ["made", "old", "old"],
    // It is gone, was made again by another program, or is not to be sent.
    ["made", "none", "then"],
    ["made", "part", "then"],
    ["made", "unread", "then"],
    ["made", "unchecked", "then"],
    ["made", "held", "then"],
    ["made", "lacking", "then"],
    ["made", "sent", "then"],
    ["held", "held", "held"],
    ["held", "looking", "held"],
    ["held", "none", "then"],
    ["held", "done", "then"],
    ["kept", "done", "kept"],
    ["kept", "looking", "kept"],
    ["kept", "none", "not"],
    ["kept", "part", "not"],
    ["gone", "none", "gone"],
    ["gone", "part", "gone"],
    ["gone", "looking", "gone"],
    ["gone", "done", "not"],
    ["gone", "old", "not"],
    ["not", "done", "not"],
    ["unread", "none", "unread"],
  ] as const)("%s, where the line says %s", (went, stands, says) => {
    expect(saidOf(went, stands)).toBe(says);
  });
});

describe("which pack is there is asked of the engine", () => {
  const answers = (...all: Outcome[]) => {
    const asked: object[] = [];
    const job = (command: object) => {
      asked.push(command);
      return { ended: Promise.resolve(all.shift() as Outcome), stop: () => {} };
    };
    return {
      asked,
      engine: { run: job, look: job, own: job } as unknown as ConstructorParameters<
        typeof PackOf
      >[0],
    };
  };
  const ok = (json: object): Outcome => ({ kind: "done", exit: 0, line: [], json }) as Outcome;

  test("by the command that makes one, told to make none", async () => {
    const { asked, engine } = answers(ok(there()));
    const one = new PackOf(engine, ROOT);
    await one.look();
    expect(asked).toEqual([
      { command: "submit", values: { made: true, json: true }, folder: ROOT },
    ]);
    expect(one.state).toMatchObject({ told: { state: "made" }, failed: null, doing: null });
  });

  test("an answer that is not that, or none, is no pack", async () => {
    const late = { kind: "late" } as Outcome;
    const { engine } = answers(ok(said()), ok(there()), late);
    const one = new PackOf(engine, ROOT);
    await one.look();
    expect(one.state).toMatchObject({ told: null, failed: { outcome: { kind: "done" } } });
    await one.look();
    expect(one.state).toMatchObject({ told: { state: "made" }, failed: null });
    await one.look();
    expect(one.state).toMatchObject({ told: null, failed: { outcome: late } });
  });

  test("one that gave way to the person is asked again, and says nothing meanwhile", async () => {
    const { asked, engine } = answers(ok(there()), { kind: "stopped" } as Outcome, ok(EARLIER));
    const one = new PackOf(engine, ROOT);
    const project = { state: { changes: 0, changing: false }, subscribe: () => () => {} };
    const leave = one.enter(project as unknown as Parameters<PackOf["enter"]>[0]);
    await vi.waitFor(() => expect(one.state.told).not.toBeNull());
    one.again();
    await vi.waitFor(() => expect(one.state.told?.pack?.version).toBe("earlier"));
    expect(asked).toHaveLength(3);
    expect(one.state.failed).toBeNull();
    leave();
  });

  test("a file that changes while the engine looks has it look again", async () => {
    const [first, second] = [Promise.withResolvers<Outcome>(), Promise.withResolvers<Outcome>()];
    const held = [first.promise, second.promise] as unknown as Outcome[];
    const one = new PackOf(new Turns(answers(...held).engine), ROOT);
    let tells = () => {};
    const project = {
      state: { changes: 0, changing: false },
      subscribe: (then: () => void) => {
        tells = then;
        return () => {};
      },
    };
    const leave = one.enter(project as unknown as Parameters<PackOf["enter"]>[0]);
    project.state = { changes: 1, changing: false };
    tells();
    expect(one.state.isOld).toBe(true);
    // What it says then is of the files as they were.
    first.resolve(ok(there()));
    await vi.waitFor(() => expect(one.state.told?.pack?.version).toBe("current"));
    expect(one.state.isOld).toBe(true);
    second.resolve(ok(EARLIER));
    await vi.waitFor(() => expect(one.state.told?.pack?.version).toBe("earlier"));
    expect(one.state.isOld).toBe(false);
    leave();
  });

  test("what was said of the folder is not said on once a pack was asked for", async () => {
    const { engine } = answers(ok(there()));
    const one = new PackOf(engine, ROOT);
    await one.look();
    one.renew(null);
    expect(one.state.told).toBeNull();
  });

  test("that it is not to be sent is remembered until another is made, or there is none", async () => {
    const { engine } = answers(ok(there()), ok(without("part")), ok(there()), ok(without("none")));
    const one = new PackOf(engine, ROOT);
    one.renew(true);
    // Another was asked for, and none was made.
    one.renew(null);
    for (let looks = 0; looks < 3; looks += 1) {
      await one.look();
      expect(one.state.isHeld).toBe(true);
    }
    await one.look();
    expect(one.state.isHeld).toBe(false);
    one.renew(true);
    one.renew(false);
    expect(one.state.isHeld).toBe(false);
  });

  test("each paper has its own, the same as long as the app runs", () => {
    const packs = new Packs(answers().engine);
    expect(packs.of(ROOT)).toBe(packs.of(`${ROOT}\\`));
    expect(packs.of(ROOT)).not.toBe(packs.of("C:\\papers\\two"));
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
    const there = { renew: vi.fn() };
    await make(on as unknown as Desk, project, there, SUBMIT, ROOT, live);
    return { on, project, there };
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

  test("its folder is looked at again however it went", async () => {
    for (const run of [done(said()), done(REFUSED, 1), cut("pack"), cut(null)]) {
      expect((await asked(run, false)).there.renew).toHaveBeenCalledOnce();
    }
  });

  test("whether the one that was made is not to be sent is remembered with it", async () => {
    const error = { code: "unexpected", says: "the engine failed", instead: [] };
    const emptied = stopped("pack", "it is in use", [], { emptied: true });
    for (const [run, isHeld] of [
      [done(said()), false],
      [done(said({ ok: false, error }), 1), true],
      [done(emptied, 2), false],
      // None was made, or nobody can tell: what was known of the one that is there stays so.
      [done(REFUSED, 1), null],
      [done({ ...REFUSED, earlier_pack: PACK }, 1), null],
      [done({ ok: true }), null],
      [cut("pack"), null],
    ] as const) {
      const { there } = await asked(run, false);
      expect(there.renew).toHaveBeenCalledExactlyOnceWith(isHeld);
    }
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
