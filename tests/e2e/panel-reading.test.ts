// A person reads the paper for its review panel, in the built app: they give a reviewer a name of their
// own, read, and find something. That is there after the app has crashed, and once they say that they have
// finished, it is in the project, sealed, and nothing of it is kept. Nor is a point that they took out while
// another program had it.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { analysed } from "../support/analysis.ts";
import { RunningApp, until } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { Lab } from "../support/lab.ts";
import { ownFolder } from "../support/own-folder.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const COUNTED = "We counted the reports of two years, and of no other.";
const AGED = "The mean age was {{results.age.mean}} years, as others found [@smith2020].";
const WHY = "Why two years? 理由を書いてください。";
const WHO = "Li Wei (李伟)";
const WIDTHS = [
  [1400, 860],
  [640, 700],
] as const;

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const kept = join(ownFolder(settings), "panel-readings");
const held = () => (existsSync(kept) ? readdirSync(kept) : []);
/** What is kept in it, or nothing while the app writes it. */
const wordsOf = (copy: string) => {
  try {
    return readFileSync(join(kept, copy), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EBUSY") throw error;
  }
};

describe("a person's reading for the panel", () => {
  let app: RunningApp;
  let lab: Lab;
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) =>
    app.page.getByRole("button", { name, exact: typeof name === "string" }).click(LONG);
  const point = (place: number) =>
    app.page
      .getByRole("listitem")
      .filter({ has: app.page.getByRole("heading", { name: `Point ${place}` }) });
  const sheet = () => app.page.getByRole("textbox", { name: "The text of manuscript/main.md" });
  /** The paragraph of the text that begins so. */
  const paragraph = (words: string) => sheet().locator(".cm-line", { hasText: words });
  const records = () => {
    const folder = join(lab.folder, "review", "round-1");
    return existsSync(folder) ? readdirSync(folder) : [];
  };

  /** The app, with who reads the paper on its page. */
  async function begin() {
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await press("Review panel");
    await app.page.getByLabel(/^Folder of the paper/).fill(lab.folder);
    await press("Show who reads");
    await app.page.getByRole("heading", { name: "Round 1" }).waitFor(LONG);
  }
  /** Holds what is on the page to the rules by which everyone can read it, wide and narrow. */
  async function seen(what: string) {
    for (const [width, height] of WIDTHS) {
      await app.page.setViewportSize({ width, height });
      await readable(app.page, `${what}, ${width} pixels wide`);
      await fits(app.page, width, what);
    }
    const [width, height] = WIDTHS[0];
    await app.page.setViewportSize({ width, height });
  }

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    lab = await Lab.open();
    await analysed(lab.folder);
    lab.write(`${COUNTED}\n\n${AGED}`);
    await begin();
  }, LONGER);
  after(async () => {
    await app?.crash();
    if (was === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = was;
    lab?.close();
    rmSync(settings, { recursive: true, force: true });
  });

  test(
    "a reviewer of the person's own is written in the project, with a person who reads",
    LONGER,
    async () => {
      await app.page.getByText(/^Nothing is written for this round yet/).waitFor();
      await press("Add a reviewer");
      const form = app.page.getByRole("form", { name: "Add a reviewer" });
      await form.getByLabel("What you call this reviewer").fill("統計家");
      await form.getByLabel("What they look at").fill("Whether what was counted is said.");
      // SHOT adding
      await press("Add this reviewer");
      await app.page.getByText("The reviewer is added.").waitFor(LONG);
      await press("Name who reads as: 統計家");
      await seen("the form that names a reader");
      // SHOT naming
      await app.page.getByLabel("Their name").fill(WHO);
      await press("Add them");
      await app.page.getByText("Who reads is saved.").waitFor(LONG);
      const panel = readFileSync(join(lab.folder, "review/panel-1.yaml"), "utf8");
      assert.match(panel, /統計家/);
      assert.match(panel, /Li Wei \(李伟\)/);
      await seen("who reads");
      // SHOT who
    },
  );

  test(
    "what they find is there again after a crash, with the words it is about",
    LONGER,
    async () => {
      await press("Read the paper as this reviewer: 統計家");
      await sheet().waitFor(LONG);
      assert.equal(await app.page.getByLabel("Who reads").inputValue(), WHO);
      // The numbers are those of the analysis, and a key changes nothing.
      await app.page.getByText("63.4").waitFor(LONG);
      await sheet().focus();
      await app.page.keyboard.press("Control+Home");
      await app.page.keyboard.type("nothing of this");
      await paragraph("We counted").click({ clickCount: 3 });
      await press("Add a point about the selected words");
      await point(1).getByText(COUNTED).waitFor();
      await point(1).getByText("Major", { exact: true }).click();
      await point(1).getByLabel("What you found").fill(WHY);
      await paragraph("The mean age").click({ clickCount: 3 });
      await press("Add a point about the selected words");
      await point(2)
        .getByText("The mean age was 63.4 years, as others found [@smith2020].")
        .waitFor();
      await point(2).getByText("Minor", { exact: true }).click();
      await point(2).getByLabel("What you found").fill("Whose age?");
      await seen("the paper as a person reads it");
      // SHOT reading
      await until("what was found is kept", () => held().length === 1 || undefined);
      await until("all of it is", () => {
        const [copy = ""] = held();
        return wordsOf(copy)?.includes("Whose age?") || undefined;
      });
      await app.crash();
      await begin();
      await app.page.getByText(/It has 2 points\.$/).waitFor();
      // SHOT begun
      await press("Go on with this reading: 統計家");
      await sheet().waitFor(LONG);
      assert.equal(await point(1).getByLabel("What you found").inputValue(), WHY);
      await press("Show in the text: point 1");
      await sheet().getByText("63.4").waitFor(LONG);
      const selected = await app.page.evaluate(() => getSelection()?.toString());
      assert.equal(selected, COUNTED);
      assert.deepEqual(records(), []);
    },
  );

  test("a point that is taken out while a backup has it goes once it can", LONG, async () => {
    await until("one copy is there", () => held().length === 1 || undefined);
    const [copy = ""] = held();
    const letGo = await holding(join(kept, copy));
    const said = app.page.getByText(/^Something you wrote as a reviewer, and filed or threw away/);
    try {
      await press("Take this point out: point 2");
      await press("Take it out");
      await said.waitFor(LONG);
      await readable(app.page, "a point that could not be removed");
      assert.equal(held().length, 2);
    } finally {
      await letGo();
    }
    // Nobody does anything.
    await until("the one with the point is gone", () => !held().includes(copy) || undefined);
    const [left = ""] = held();
    const words = await until("what is left can be read", () => wordsOf(left));
    assert.ok(words.includes(WHY) && !words.includes("Whose age?"));
    await said.waitFor({ ...LONG, state: "detached" });
  });

  test(
    "once they have finished it is in the project, and nothing of it is kept",
    LONGER,
    async () => {
      await press("I have finished");
      await app.page.getByText("Something is missing. It is marked above.").waitFor();
      await app.page.getByText("minor revision", { exact: true }).click();
      await press("I have finished");
      await app.page
        .getByText("The engine found the words of every point in the paper.")
        .waitFor(LONG);
      await seen("the question before it is filed");
      // SHOT asking
      assert.deepEqual(records(), []);
      await press("File it and seal it");
      await app.page.getByText(/^Your reading is filed and sealed/).waitFor(LONG);
      assert.equal(records().length, 1);
      await app.page.getByText(/^1 round was read/).waitFor(LONG);
      await app.page.getByText(WHY).waitFor();
      // SHOT filed
      await until("the copy is gone", () => held().length === 0 || undefined);
      await seen("the page once it is filed");
      // What the app reads by itself has ended by then, so that the folder can go.
      await app.page
        .getByText("The engine is looking up who reads this paper.")
        .waitFor({ state: "detached", ...LONG });
    },
  );

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
