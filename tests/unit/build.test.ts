import { expect, test, vi } from "vitest";
import { Builds, builtIn, canBeDraft, wentHow } from "../../src/build/build.ts";
import { Desk, type Run } from "../../src/commands/desk.ts";
import type { JobEvent, Outcome } from "../../src/engine/client.ts";
import { command } from "../support/shell.ts";

const BUILD = command("build", "produce the .docx");
const ROOT = "C:\\papers\\論文 1";
const WORD = `${ROOT}\\out\\manuscript.docx`;

const ended = (printed: string, exit = 0, more = {}): Run => ({
  ...{ kind: "ended", folder: ROOT, more, printed, cut: false, report: null, before: null },
  outcome: { kind: "done", exit, line: [], json: null },
});

test("each document the engine says it built is found, in its order and once", () => {
  const printed = [
    `built ${WORD} (offline)`,
    "  a warning that something was built C:\\elsewhere\\old.docx (offline)",
    `built ${ROOT}\\out\\supplementary.docx (supplementary material, its own document)`,
    `built ${ROOT}\\out\\key points.docx (a box the journal takes as a file of its own, left out of the manuscript)`,
    `built ${ROOT}\\out\\one.docx (2)\\paper.pdf`,
    `built ${ROOT}\\out\\code-links.html (the page of code links)`,
    `built ${WORD} (offline)`,
    "",
  ];
  const all = [
    WORD,
    `${ROOT}\\out\\supplementary.docx`,
    `${ROOT}\\out\\key points.docx`,
    `${ROOT}\\out\\one.docx (2)\\paper.pdf`,
  ];
  expect(builtIn(ended(printed.join("\n")))).toEqual(all);
  expect(builtIn(ended(printed.join("\r\n")))).toEqual(all);
  expect(builtIn(ended("4 failing; not building. Use --skip-checks to override.\n"))).toEqual([]);
});

test.each([
  ["built", `built ${WORD} (offline)\n`, 0, {}],
  ["draft", `built ${WORD} (offline)\n`, 0, { skip_checks: true }],
  // The engine built it and says that it is not to be sent.
  ["doubtful", `built ${WORD} (offline)\n`, 1, {}],
  ["doubtful", `built ${WORD} (offline)\n`, 1, { skip_checks: true }],
  ["not", "2 failing; not building.\n", 1, {}],
  ["not", "it is probably open in Word\n", 2, {}],
  // It says that it went well, and names nothing the app can show.
  ["done", "", 0, {}],
] as const)("a build that went so is said to be %s", (how, printed, exit, more) => {
  expect(wentHow(ended(printed, exit, more))).toBe(how);
});

test.each([
  [true, "a finding\n\n4 failing; not building. Use --skip-checks to override.\r\n", 1, {}],
  // A draft that was asked for is refused for something else.
  [false, "4 failing; not building. Use --skip-checks to override.\n", 1, { skip_checks: true }],
  // These end with 1 as well, and a draft would end the same way.
  [false, "manuscript-guard: the PDF is not built: ! Undefined control sequence.\n", 1, {}],
  [false, "manuscript-guard: pandoc read the text otherwise than the checks\n", 1, {}],
  [false, "manuscript-guard: it is probably open in Word\n", 2, {}],
  [false, `built ${WORD} (offline)\n`, 1, {}],
] as const)("whether a draft can be built after that is %s: %s", (can, printed, exit, more) => {
  expect(canBeDraft(ended(printed, exit, more))).toBe(can);
});

test.each<Outcome>([{ kind: "stopped" }, { kind: "lost" }, { kind: "busy", command: "check" }])(
  "one that did not run to its end is said as any other: %s",
  (outcome) => {
    expect(wentHow({ ...ended(""), kind: "ended", outcome } as Run)).toBeNull();
  },
);

/** Builds whose engine says what the test has it say. */
function building() {
  const jobs: { asked: object; on: (event: JobEvent) => void; end: (outcome: Outcome) => void }[] =
    [];
  const engine = {
    run: (asked: object, on: (event: JobEvent) => void) => {
      const { promise, resolve } = Promise.withResolvers<Outcome>();
      jobs.push({ asked, on, end: resolve });
      return { ended: promise, stop: () => resolve({ kind: "stopped" }) };
    },
  };
  const project = { built: vi.fn() };
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  return { builds: new Builds(new Desk(engine), documents, project), jobs, project };
}

test.each([
  [{ live: false, unchecked: false }, { offline: true }],
  [
    { live: false, unchecked: true },
    { offline: true, skip_checks: true },
  ],
  [{ live: true, unchecked: false }, {}],
])("asked for %o, the engine is given %o", (wanted, values) => {
  const { builds, jobs } = building();
  void builds.start(BUILD, ROOT, wanted);
  expect(jobs.map((one) => one.asked)).toEqual([{ command: "build", values, folder: ROOT }]);
});

test("the project is told of what was built in it, and of nothing where nothing can have been", async () => {
  const { builds, jobs, project } = building();
  const first = builds.start(BUILD, ROOT, { live: false, unchecked: false });
  jobs[0]?.on({ kind: "output", stream: "stdout", text: "2 failing; not building.\n" });
  jobs[0]?.end({ kind: "done", exit: 1, line: [], json: null });
  await first;
  expect(project.built).not.toHaveBeenCalled();
  const second = builds.start(BUILD, ROOT, { live: false, unchecked: true });
  jobs[1]?.on({ kind: "output", stream: "stdout", text: `built ${WORD} (offline)\n` });
  jobs[1]?.end({ kind: "done", exit: 0, line: [], json: null });
  await second;
  expect(project.built).toHaveBeenCalledExactlyOnceWith(ROOT);
  // One that is stopped may have written a document it had not named yet.
  const third = builds.start(BUILD, ROOT, { live: false, unchecked: false });
  jobs[2]?.end({ kind: "stopped" });
  await third;
  expect(project.built).toHaveBeenCalledTimes(2);
});
