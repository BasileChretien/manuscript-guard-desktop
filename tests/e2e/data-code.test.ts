// The data and the code in the built app: the person says which data go in and how to ask for the rest,
// the engine writes it in the project, and the one file to deposit is made and stands on the disk.

import assert from "node:assert/strict";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { paperWithData } from "../support/data-paper.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
/** Several of the engine's commands one after the other. Each wait ends before, and so says which. */
const LONGER = { timeout: 420_000 };

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
/** Its name is long and has no place to break, as many a person's has. */
const folder = mkdtempSync(join(tmpdir(), "manuscript_guard_a_paper_that_has_a_long_name_論文-"));
const settled = () => readFileSync(join(folder, "paper.yaml"), "utf8");
/** The files to deposit that are there. */
const made = () => {
  const packages = join(folder, "build", "package");
  return existsSync(packages) ? readdirSync(packages).filter((one) => one.endsWith(".zip")) : [];
};

describe("the page where the data and the code are made ready to be deposited", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const region = (name: string) => app.page.getByRole("region", { name, exact: true });
  const line = () => region("Data and code");
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click();
  const says = (what: string | RegExp) => line().getByText(what).first().waitFor(LONG);
  /** Holds each size of the window to what everyone can read and use. */
  const looksRight = async (what: string) => {
    for (const [width, height] of [
      [1100, 780],
      [1600, 900],
      [640, 700],
    ] as const) {
      await app.page.setViewportSize({ width, height });
      await readable(app.page, `${what}, ${width} pixels wide`);
      await fits(app.page, width, `${what}, ${width} pixels wide`);
    }
  };

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    await paperWithData(folder);
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await press("Your project");
    await app.page.getByLabel(/^The project’s folder/).fill(folder);
    await press("Open the project");
    await app.page.getByRole("button", { name: "Send it" }).click(LONG);
  }, LONG);
  after(async () => {
    await app?.crash();
    if (kept === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = kept;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("it says what keeps the file from being made, and everyone can read it", LONG, async () => {
    await says(/keep the file from being made\.$/);
    await says(/^the project has no licence file/);
    for (const one of await line().locator("summary").all()) await one.click();
    await looksRight("the page before anything is said of the data");
  });

  test(
    "what the person says is written, and the file is made and is old once a file changes",
    LONGER,
    async () => {
      const before = settled();
      // A switch is drawn beside its box, and is pressed as a person does.
      await region("Which data go in").getByText("data/ages.csv", { exact: true }).click();
      assert.equal(settled(), before);
      await press("Write which data go in");
      await region("Which data go in").getByText("It is written in paper.yaml.").waitFor(LONG);
      assert.match(settled(), /data\/ages\.csv/);
      await region("How to ask for the rest").getByRole("textbox").fill("Write to the register.");
      await press("Write how to ask");
      await region("How to ask for the rest")
        .getByText("It is written in paper.yaml.")
        .waitFor(LONG);
      assert.match(settled(), /Write to the register\./);
      await region("The licence").getByRole("textbox").fill("mit");
      await press("Write the licence");
      await region("The licence").getByText("It is written in paper.yaml.").waitFor(LONG);
      assert.match(settled(), /MIT/);
      // It is the one thing that is left, and the person adds it in the folder.
      await says("1 thing keeps the file from being made.");

      writeFileSync(join(folder, "LICENSE"), "An invented licence.\n");
      await says(
        "Nothing keeps the file from being made. The app does not look for one that was made before.",
      );
      assert.deepEqual(made(), []);
      await press("Make the file");
      await says(/The file is made, and the project has not changed since\./);
      assert.equal(made().length, 1);
      await line()
        .getByRole("button", { name: `Show ${made()[0]} in its folder` })
        .waitFor(LONG);
      await looksRight("the page with a file that is made");

      // Somebody writes in a file of the project in another program.
      appendFileSync(join(folder, "data", "ages.csv"), "64\n");
      await says(/The project has changed since the file was made\./);
      await looksRight("the page with a file from before a change");
    },
  );

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
