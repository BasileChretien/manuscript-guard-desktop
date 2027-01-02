import { expect, test, vi } from "vitest";
import type { Run } from "../../src/commands/desk.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import type { Call, Outcome } from "../../src/engine/client.ts";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import type { Heard } from "../../src/project/since.ts";
import {
  commandFor,
  isOf,
  Proofs,
  proofIn,
  standingOf,
  toldOf,
  wrongIn,
} from "../../src/send/proof.ts";
import {
  ABLE,
  COMPARES,
  DASH,
  DIGIT,
  exitOf,
  FILE,
  NAME,
  refused,
  report,
  WORDS,
} from "../support/proof.ts";
import { CAPABLE, ROOT } from "../support/send.ts";

const COMMAND = COMPARES as unknown as Command;
const SECOND = "C:\\Downloads\\second.pdf";
const FILLED = { proof: FILE, isOther: false, against: "", isSupplement: false };

/** An engine that ends what it is asked when the test says so, or when it is stopped. */
function engine() {
  const jobs: { call: Call; end: (outcome: Outcome) => void; stop: () => void }[] = [];
  const run = (call: Call) => {
    const { promise, resolve } = Promise.withResolvers<Outcome>();
    const stop = vi.fn();
    jobs.push({ call, end: resolve, stop });
    return { ended: promise, stop };
  };
  return { jobs, proofs: new Proofs({ run }) };
}
function project() {
  let state: ProjectState = { ...CLOSED, folder: ROOT };
  const told = new Set<() => void>();
  const heard = {
    get state() {
      return state;
    },
    subscribe: (one: () => void) => {
      told.add(one);
      return () => told.delete(one);
    },
  } as Heard;
  const changes = () => {
    state = { ...state, changes: state.changes + 1 };
    for (const one of [...told]) one();
  };
  return { heard, changes, heardBy: () => told.size };
}
const done = (json: ReturnType<typeof report> | ReturnType<typeof refused>): Outcome =>
  ({ kind: "done", exit: exitOf(json), line: ["proof"], json }) as unknown as Outcome;
const ended = (outcome: Outcome) =>
  ({ kind: "ended", outcome, folder: ROOT, more: { proof: FILE } }) as unknown as Run;

test("only the file is given where nothing else was filled in", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  one.fill({ proof: `"${FILE}"`, against: "C:\\old.docx" });
  void one.compare(COMMAND, project().heard);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  expect(jobs[0]?.call).toEqual({
    ...{ command: "proof", folder: ROOT, values: { proof: FILE, json: true } },
  });
});

test("another document is given where the person names one, and the supplement where it is that", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  one.fill({ proof: FILE, isOther: true, against: " C:\\sent.docx ", isSupplement: true });
  void one.compare(COMMAND, project().heard);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  expect(jobs[0]?.call.values).toEqual({
    ...{ proof: FILE, against: "C:\\sent.docx", supplementary: true, json: true },
  });
});

test.each([
  ["no file", { proof: " " }, { proof: "missing", against: null }],
  ["the name of a file alone", { proof: "proof.pdf" }, { proof: "not-whole", against: null }],
  ["no other document", { isOther: true }, { proof: null, against: "missing" }],
  ["one that is not used", { against: "sent.docx" }, { proof: null, against: null }],
  ["a name alone", { isOther: true, against: "a.docx" }, { proof: null, against: "not-whole" }],
])(
  "%s: what is wrong with the paths is known, and nothing is asked then",
  async (_, now, wrong) => {
    const { jobs, proofs } = engine();
    const one = proofs.of(ROOT);
    one.fill({ ...FILLED, ...now });
    expect(wrongIn(one.state.filled)).toEqual(wrong);
    const isSound = Object.values(wrong).every((each) => each === null);
    void one.compare(COMMAND, project().heard);
    await new Promise((resolve) => setTimeout(resolve));
    expect(jobs).toHaveLength(Number(isSound));
    expect(one.state.isTried).toBe(!isSound);
    one.fill({ proof: FILE });
    expect(one.state.isTried).toBe(false);
  },
);

test("a proof that is dropped while one is read takes its place, and the last of them is compared", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  const { heard } = project();
  void one.take(COMMAND, heard, FILE);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  void one.take(COMMAND, heard, "C:\\Downloads\\not-this.pdf");
  void one.take(COMMAND, heard, SECOND);
  expect(jobs[0]?.stop).toHaveBeenCalledOnce();
  expect(one.state).toMatchObject({ filled: { proof: SECOND }, dropped: 3 });
  await new Promise((resolve) => setTimeout(resolve));
  // The engine has one at a time.
  expect(jobs).toHaveLength(1);
  jobs[0]?.end({ kind: "stopped" } as Outcome);
  await vi.waitFor(() => expect(jobs).toHaveLength(2));
  expect(jobs[1]?.call.values).toMatchObject({ proof: SECOND });
  jobs[1]?.end(done(report()));
  await new Promise((resolve) => setTimeout(resolve));
  expect(jobs).toHaveLength(2);
  const { run } = one.desk.of(COMMAND);
  expect(run && proofIn(run)).toBe(SECOND);
});

test("one that could not be begun stops none that is read", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  const { heard } = project();
  void one.take(COMMAND, heard, FILE);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  one.fill({ proof: "" });
  void one.compare(COMMAND, heard);
  expect(jobs[0]?.stop).not.toHaveBeenCalled();
});

test("what changes in the project while it is compared and after is known, until the next one", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  const { heard, changes } = project();
  expect(one.state.since).toBe("unsure");
  void one.take(COMMAND, heard, FILE);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  expect(one.state.since).toBe("same");
  changes();
  jobs[0]?.end(done(report()));
  await vi.waitFor(() => expect(one.desk.of(COMMAND).run?.kind).toBe("ended"));
  expect(one.state.since).toBe("changed");
  void one.compare(COMMAND, heard);
  await vi.waitFor(() => expect(jobs).toHaveLength(2));
  expect(one.state.since).toBe("same");
});

test("a comparison is of what is filled in until any of that is another", () => {
  const more = { proof: FILE, json: true };
  const of = (given: object) => ({ ...ended(done(report())), more: { ...more, ...given } }) as Run;
  // What is typed of another document counts where it is turned on, and marks around a path do not.
  const filled = { ...FILLED, proof: `"${FILE}"`, against: "C:\\sent.docx" };
  expect(isOf(of({}), filled)).toBe(true);
  expect(isOf(of({}), { ...filled, proof: SECOND })).toBe(false);
  expect(isOf(of({}), { ...filled, isOther: true })).toBe(false);
  expect(isOf(of({}), { ...filled, isSupplement: true })).toBe(false);
  expect(isOf(of({ against: "C:\\sent.docx" }), { ...filled, isOther: true })).toBe(true);
  expect(isOf(of({ against: "C:\\sent.docx" }), filled)).toBe(false);
  expect(isOf(of({ supplementary: true }), { ...filled, isSupplement: true })).toBe(true);
});

test("the project is followed for the last comparison alone", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  const { heard, heardBy } = project();
  for (const count of [1, 2]) {
    void one.take(COMMAND, heard, FILE);
    await vi.waitFor(() => expect(jobs).toHaveLength(count));
    expect(heardBy()).toBe(1);
    jobs.at(-1)?.end(done(report()));
  }
});

test("each paper has its own, whose run goes on while another paper's begins", async () => {
  const { jobs, proofs } = engine();
  const one = proofs.of(ROOT);
  const other = proofs.of("D:\\two");
  expect(proofs.of(`${ROOT.toLowerCase()}\\`)).toBe(one);
  void one.take(COMMAND, project().heard, FILE);
  void other.take(COMMAND, project().heard, SECOND);
  await vi.waitFor(() => expect(jobs).toHaveLength(2));
  expect(jobs[0]?.stop).not.toHaveBeenCalled();
  expect(one.state.filled.proof).toBe(FILE);
});

test("what is dropped goes to the line that is on the screen, and to none once it has gone", async () => {
  const { jobs, proofs } = engine();
  const { heard } = project();
  const one = proofs.of(ROOT);
  const other = proofs.of("D:\\two");
  expect(proofs.isHere).toBe(false);
  proofs.take(FILE);
  const leave = proofs.enter(one, COMMAND, heard);
  const leaveOther = proofs.enter(other, COMMAND, heard);
  // The one before goes after the one that comes has come.
  leave();
  expect(proofs.isHere).toBe(true);
  proofs.take(FILE);
  await vi.waitFor(() => expect(jobs).toHaveLength(1));
  expect(other.state.filled.proof).toBe(FILE);
  expect(one.state.filled.proof).toBe("");
  leaveOther();
  expect(proofs.isHere).toBe(false);
});

test.each([
  ["no run", null, { kind: "none" }],
  ["one that goes", { kind: "running" } as Run, { kind: "comparing" }],
  ["corrections", ended(done(report(DIGIT, WORDS, NAME))), { kind: "asks", count: 2 }],
  ["changed words alone", ended(done(report(WORDS, DASH))), { kind: "words", count: 1 }],
  ["what is only told", ended(done(report(DASH))), { kind: "clean" }],
  ["nothing", ended(done(report())), { kind: "clean" }],
  ["a refusal", ended(done(refused("unreadable", "no text"))), { kind: "not" }],
  ["one that was stopped", ended({ kind: "stopped" } as Outcome), { kind: "not" }],
  ["half an answer", ended(done({ ...report(DIGIT), corrections: 2 })), { kind: "unread" }],
] as const)("where it stands after %s", (_, run, stands) => {
  expect(standingOf(run)).toEqual(stands);
});

test("what was said of it is there only once it has ended", () => {
  expect(toldOf(null)).toBeNull();
  expect(toldOf({ kind: "running" } as Run)).toBeNull();
  expect(toldOf(ended(done(report())))).toMatchObject({ kind: "report" });
});

test("an engine that cannot say it as data has no such line", () => {
  const capable = (commands: unknown) => ({ ...ABLE, commands }) as unknown as Capabilities;
  expect(commandFor(capable(ABLE.commands))).toBe(COMPARES);
  expect(commandFor(capable(CAPABLE.commands))).toBeNull();
  for (const field of ["proof", "against", "supplementary", "json"]) {
    const properties = Object.fromEntries(
      Object.entries(COMPARES.arguments.properties).filter(([name]) => name !== field),
    );
    const less = { ...COMPARES, arguments: { ...COMPARES.arguments, properties } };
    expect(commandFor(capable([less]))).toBeNull();
  }
});
