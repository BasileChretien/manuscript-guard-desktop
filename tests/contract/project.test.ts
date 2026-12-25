// The project's screen against the pinned engine: a new project is looked at as the app looks at it,
// nothing the app watches is written by that, and what the person runs goes first.

import { once } from "node:events";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { text } from "node:stream/consumers";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import type { Job, Outcome } from "../../src/engine/client.ts";
import { joinsNext, KINDS, WHO } from "../../src/project/next.ts";
import { Project, type ProjectState } from "../../src/project/project.ts";
import { Turns } from "../../src/project/turns.ts";

/** The words the engine's own schema allows. */
const WORDS = `
import json
from importlib.resources import files
from manuscript_guard.guide.model import SCHEMA
schema = next(files("manuscript_guard").rglob("next.schema.json"))
said = json.loads(schema.read_text(encoding="utf-8"))
found = {}
def look(at, name=""):
    if isinstance(at, dict):
        if "enum" in at:
            found.setdefault(name, at["enum"])
        for key, one in at.items():
            look(one, key)
    elif isinstance(at, list):
        for one in at:
            look(one, name)
look(said)
print(json.dumps({"schema": SCHEMA, "kind": found["kind"], "who": found["who"]}))
`;

/** By its whole name, as the engine gives it: that of the computer's temporary folder can be a short
 * one, such as `RUNNER~1`. */
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
let engine: PinnedEngine;
let capabilities: Capabilities;

beforeAll(async () => {
  // Where a runner of CI says that it is one, the engine keeps nothing between two checks, and would
  // write nothing in any case.
  vi.stubEnv("CI", undefined);
  engine = startPinnedEngine();
  capabilities = (await engine.client.capabilities()) as Capabilities;
  mkdirSync(paper);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: paper },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  // The app leaves out all of a folder named `build`. In one of another name it hears of what a check
  // writes, unless that is in `.cache`.
  appendFileSync(join(paper, "paper.yaml"), "\npaths:\n  build: out\n");
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

/** A project the test looks at, and changes when it says so. */
function project(turns = new Turns(engine.client), joins = joinsNext(capabilities)) {
  const watched: string[] = [];
  const watcher = {
    watch: async (folder: string) => {
      watched.push(folder);
    },
    leave: async () => {},
  };
  const one = new Project(turns, watcher, () => joins);
  const until = (is: (state: ProjectState) => boolean) =>
    new Promise<ProjectState>((resolve) => {
      const look = () => {
        if (is(one.state)) resolve(one.state);
      };
      one.subscribe(look);
      look();
    });
  return { one, watched, until, looked: () => until((state) => state.doing === null) };
}

/** Each file outside the folders named `.cache` with when it was last written. */
const written = () =>
  readdirSync(paper, { recursive: true, encoding: "utf8" })
    .filter((one) => !one.split(sep).includes(".cache"))
    .map((one) => ({ one, is: statSync(join(paper, one)) }))
    .filter(({ is }) => is.isFile())
    .map(({ one, is }) => `${one} ${is.mtimeMs}`);

test("the app knows each kind of folder and each who the engine can say", async () => {
  const python = startPython(["-c", WORDS]);
  const [said, log] = await Promise.all([text(python.stdout), text(python.stderr)]);
  if (python.exitCode === null) await once(python, "close");
  expect(log).toBe("");
  const words = JSON.parse(said);
  expect([...words.kind].sort()).toEqual([...KINDS].sort());
  expect([...words.who].sort()).toEqual([...WHO].sort());
});

/** The turns of an engine that notes what it is asked to run. */
function noting() {
  const ran: Pick<Job, "command" | "values">[] = [];
  const turns = new Turns({
    run: (job, on) => {
      ran.push({ command: job.command, values: job.values });
      return engine.client.run(job, on);
    },
  });
  return { ran, turns };
}

test("what one run says of a project is what the two commands say of it", async () => {
  const together = noting();
  const apart = noting();
  const looks = [project(together.turns), project(apart.turns, false)];
  const said: ProjectState[] = [];
  // One after the other: the engine runs one job at a time in a folder.
  for (const { one, looked } of looks) {
    one.open(paper);
    said.push(await looked());
  }
  expect(together.ran).toEqual([{ command: "check", values: { json: true, next: true } }]);
  expect(apart.ran.map((one) => one.command)).toEqual(["next", "check"]);
  const [joined, separate] = said;
  expect(joined?.next?.actions.length).toBeGreaterThan(1);
  expect(joined?.next).toEqual(separate?.next);
  expect(joined?.report).toEqual(separate?.report);
  expect([joined?.failed, separate?.failed]).toEqual([null, null]);
});

test("a new project says what to do and what was found, and nothing that is watched is written", async () => {
  const before = written();
  const { one, watched, looked } = project();
  one.open(join(paper, "manuscript"));
  const { next, report, failed } = await looked();
  expect(failed).toBeNull();
  expect(next).toMatchObject({ kind: "project", stage: { name: "design" } });
  expect(next?.actions.length).toBeGreaterThan(1);
  expect(next?.actions.some((each) => each.asked.length > 0)).toBe(true);
  expect(next?.actions.some((each) => (each.choice?.options.length ?? 0) > 1)).toBe(true);
  expect(report?.stage).toBe("design");
  // It was opened from a folder inside it.
  expect(watched.map((each) => join(each))).toEqual([join(paper, "manuscript"), paper]);
  expect(written()).toEqual(before);
  expect(existsSync(join(paper, "out", ".cache"))).toBe(true);
});

test("a folder that is no project, one that is not there and one that cannot be read are told", async () => {
  const empty = join(home, "empty");
  const broken = join(home, "broken");
  mkdirSync(empty);
  mkdirSync(broken);
  writeFileSync(join(broken, "paper.yaml"), "title: [unclosed\n");
  const looks = [empty, broken, join(home, "nowhere")].map(async (folder) => {
    const { one, looked } = project(new Turns(engine.client));
    one.open(folder);
    return looked();
  });
  const [none, unreadable, missing] = await Promise.all(looks);
  expect(none?.next).toMatchObject({ kind: "none", error: null });
  expect(unreadable?.next?.kind).toBe("unreadable");
  expect(unreadable?.next?.error).toContain("paper.yaml");
  // The engine does not start a job in a folder that is not there.
  expect(missing).toMatchObject({ next: null, failed: { outcome: { kind: "refused" } } });
});

test("what the person runs in the folder goes before the app's own check, which is made after", async () => {
  const { ran, turns } = noting();
  const { one, looked } = project(turns);
  one.open(paper);
  await vi.waitFor(() => expect(ran.at(-1)?.command).toBe("check"), 60_000);
  const theirs: Outcome = await turns.run(
    { command: "stages", values: {}, folder: paper },
    () => {},
  ).ended;
  expect(theirs).toMatchObject({ kind: "done", exit: 0 });
  expect(one.state.report).toBeNull();
  const { report, failed } = await looked();
  expect(failed).toBeNull();
  expect(report?.stage).toBe("design");
});
