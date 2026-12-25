// A program of the computer's that the engine starts, as it starts R, ends with the run it is for.
// Windows starts such a program outside the app's package, and takes it out of the job objects that
// end the engine's own. So this is tried on the installed app, by the workflow "Package", and on the
// built one, which is in no package.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, describe, type TestContext, test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { alive, RunningApp, until } from "../support/app.ts";

const LONG = { timeout: 180_000 };
const SUPPORT = join(import.meta.dirname, "../support");
/** The name Windows gives an installed package's program is in this folder. */
const INSTALLED = /[\\/]WindowsApps[\\/]/i.test(process.env.APP_PROGRAM ?? "");
/** How long after its end a run's programs may still be there. */
const SOON = 5_000;

describe("a program of the computer's", () => {
  const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
  let app: RunningApp;
  /** What the program of this run writes, a line at a time, */
  let lines = "";
  /** and the two processes it is. */
  let started: number[] = [];
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).first().click();

  before(async () => {
    for (const one of ["analysis", "manuscript", "results"]) mkdirSync(join(folder, one));
    const paper = "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: drafting\n";
    writeFileSync(join(folder, "paper.yaml"), paper);
    writeFileSync(join(folder, "manuscript", "main.md"), "# Results\n\nMost improved.\n");
    const result = {
      schema: "manuscript-guard/results/1",
      provenance: { generated_by: "analysis/01_long.R" },
      quantities: {},
    };
    writeFileSync(join(folder, "results", "01_long.json"), JSON.stringify(result));
    app = await RunningApp.start();
    await app.page.getByRole("heading", { level: 1, name: /ready/i }).waitFor(LONG);
    await press("All tools");
    await press(/^verify /);
    await app.page.getByLabel(/^Folder to work in/).fill(folder);
    await app.page
      .getByRole("textbox", { name: "--rscript" })
      .fill(join(SUPPORT, "rscript", "Rscript.cmd"));
  }, LONG);
  // One that has not ended writes on, and is none of the next test's.
  afterEach(() => {
    for (const id of alive(started)) process.kill(id);
  });
  after(async () => {
    await app?.crash();
    rmSync(folder, { recursive: true, force: true });
  });

  /** Runs the analysis, and comes back once its two programs write. */
  async function runs(t: TestContext): Promise<void> {
    started = [];
    lines = join(folder, `${t.name}.txt`);
    writeFileSync(join(folder, "analysis", "01_long.R"), `# ${lines}\n`);
    await press("Run");
    await press("Run it");
    await until("the program writes", () => existsSync(lines) || null);
    started = readFileSync(`${lines}.ids`, "utf-8").split(" ").map(Number);
    assert.equal(alive(started).length, 2);
    // Where the app is installed, a trial of programs that are all in the package would show nothing.
    assert.deepEqual(new Set(inPackage(app.engine())), new Set([INSTALLED]));
    assert.deepEqual(inPackage(started), [false, false]);
    t.diagnostic(`the engine is ${INSTALLED ? "in the package" : "in no package"}`);
  }

  async function hasEnded(): Promise<void> {
    await pause(SOON);
    const written = statSync(lines).size;
    await pause(1_000);
    const writes = statSync(lines).size !== written;
    // Looked at too late, a program that nothing ended is gone as well.
    const byItself = readFileSync(lines, "utf-8").includes("by itself");
    const none = { alive: [], writes: false, byItself: false };
    assert.deepEqual({ alive: alive(started), writes, byItself }, none);
  }

  test("ends when the person presses Stop", LONG, async (t) => {
    await runs(t);
    await press("Stop");
    await app.page.getByText(/^You stopped it/).waitFor(LONG);
    await hasEnded();
  });

  test("ends when the app crashes", LONG, async (t) => {
    await runs(t);
    await app.crash();
    await hasEnded();
  });
});

/** Of each process, whether Windows has it in a package. */
function inPackage(ids: readonly number[]): boolean[] {
  const script = join(SUPPORT, "in-package.ps1");
  const shell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
  const said = execFileSync("powershell.exe", [...shell, "-Ids", ids.join(",")], {
    encoding: "utf-8",
  });
  return said.split(/\r?\n/).flatMap((one) => (one === "" ? [] : [one === "True"]));
}
