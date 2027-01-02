// The figures in the built app: each is listed, the picture is drawn beside the engine's questions, what the
// person sees is there again after a crash, it is filed on their yes, and a figure that is drawn again is
// asked again. The paper and its picture are invented.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp, until } from "../support/app.ts";
import { ownFolder } from "../support/own-folder.ts";
import { PICTURED, pictured, REDRAWN } from "../support/pictured-paper.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const { FILE, RECORD, CAPTION, ALT } = PICTURED;
const WHO = "Li Wei (李伟)";
const SAW = "軸に名前がありません。 The axis has no name.";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-図 3-")));
const kept = join(ownFolder(settings), "figure-readings");
const held = () => (existsSync(kept) ? readdirSync(kept) : []);

describe("the figures of a paper", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string) => app.page.getByRole("button", { name, exact: true }).click(LONG);
  const line = () => app.page.getByRole("region", { name: "The figures" });
  const says = (what: string | RegExp) => line().getByText(what).first().waitFor(LONG);
  const picture = () => app.page.getByRole("img", { name: "The picture of ages.svg" });
  const questions = () => app.page.getByRole("radiogroup", { name: "Is it so?" });
  /** The bars of the picture that is on the page, by what is drawn and not by what is in the file. */
  const isDrawn = () =>
    picture().evaluate((one) => one instanceof HTMLImageElement && one.naturalWidth > 0);
  /** Holds each size of the window to what everyone can read and use. */
  const looksRight = async (what: string) => {
    for (const [width, height] of [
      [1600, 900],
      [640, 700],
      [1100, 780],
    ] as const) {
      await app.page.setViewportSize({ width, height });
      await readable(app.page, `${what}, ${width} pixels wide`);
      await fits(app.page, width, `${what}, ${width} pixels wide`);
    }
  };
  /** They answer each question, the first with a no. */
  const answers = async () => {
    for (let at = 0; at < 7; at += 1) {
      await questions()
        .nth(at)
        .getByText(at === 0 ? "No" : "Yes", { exact: true })
        .click();
      await app.page
        .getByLabel("What you saw")
        .nth(at)
        .fill(at === 0 ? SAW : `I saw it: ${at}.`);
    }
  };

  /** The app, at the page "Send it" of the paper. */
  async function begin() {
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await press("Your project");
    await app.page.getByLabel(/^The project’s folder/).fill(folder);
    await press("Open the project");
    await press("Send it");
  }

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    await pictured(folder);
    await begin();
  }, LONGER);
  after(async () => {
    await app?.crash();
    if (was === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = was;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("each figure is listed, and its page has the picture with its words", LONGER, async () => {
    await says(/^Nobody has looked/);
    await says(/1 figure still has to be looked at/);
    await looksRight("the line of the figures");
    // SHOT line
    await press("Look at it: ages.svg");
    await picture().waitFor(LONG);
    await until("the picture is drawn", async () => (await isDrawn()) || undefined);
    await app.page.getByText(CAPTION).waitFor();
    await app.page.getByText(ALT).waitFor();
    await app.page.getByLabel("Who looks").waitFor(LONG);
    assert.equal(await questions().count(), 7);
    await looksRight("the page of a figure");
    // SHOT page
  });

  test("what they saw is there again after a crash, and nothing is filed", LONGER, async () => {
    await app.page.getByLabel("Who looks").fill(WHO);
    await answers();
    await press("Raise something");
    await app.page.getByText("Must be put right", { exact: true }).click();
    await app.page.getByLabel("What it is").fill(SAW);
    await until("what was written is kept", () => held().length === 1 || undefined);
    await until("all of it is", () => {
      const [copy = ""] = held();
      const words = readFileSync(join(kept, copy), "utf8");
      return words.split("軸に名前がありません").length === 3 || undefined;
    });
    await app.crash();
    await begin();
    await says("You began to look at it, and have not finished.");
    await press("Look at it: ages.svg");
    await app.page.getByLabel("Who looks").waitFor(LONG);
    assert.equal(await app.page.getByLabel("Who looks").inputValue(), WHO);
    assert.equal(await app.page.getByLabel("What it is").inputValue(), SAW);
    assert.ok(!existsSync(join(folder, RECORD)));
  });

  test("it is filed on the yes, whole, and nothing of it is kept", LONGER, async () => {
    await press("I have finished");
    await app.page.getByText("Something is missing. It is marked above.").waitFor(LONG);
    await app.page.getByText("Something has to be put right first", { exact: true }).click();
    await press("I have finished");
    await app.page.getByRole("heading", { name: "File what you saw?" }).waitFor(LONG);
    await app.page.getByText("You answered no to 1 question.").waitFor();
    assert.ok(!existsSync(join(folder, RECORD)));
    await looksRight("the question before it is filed");
    // SHOT asking
    await press("Yes, file it");
    await app.page.getByText("What you saw is filed in:").waitFor(LONG);
    const record = readFileSync(join(folder, RECORD), "utf8");
    assert.ok(record.includes(WHO) && record.split("軸に名前がありません").length === 3, record);
    await until("the copy is gone", () => held().length === 0 || undefined);
    await looksRight("the page once it is filed");
    // SHOT filed
  });

  test("a figure that is drawn again is shown as it is now, and asked again", LONGER, async () => {
    const before = await picture().getAttribute("src");
    writeFileSync(join(folder, FILE), REDRAWN);
    await app.page.getByText(/^The figure was drawn again after this/).waitFor(LONG);
    await until("the new picture is there", async () => {
      const now = await picture().getAttribute("src");
      return (now !== before && (await isDrawn())) || undefined;
    });
    await app.page.getByLabel("Who looks").waitFor(LONG);
    assert.equal(await app.page.getByLabel("What you saw").first().inputValue(), "");
    await press("Back to “Send it”");
    await says("Drawn again since");
    await looksRight("the line with a figure that was drawn again");
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
