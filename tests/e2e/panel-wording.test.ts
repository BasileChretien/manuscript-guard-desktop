// A wording that a reader of the panel asks for, in the built app: it is shown in its paragraph, the person
// is led to it in the text, and it is in the file and in the reader's record once they accept it, and in
// neither before or where they refuse it.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { RunningApp } from "../support/app.ts";
import { Lab } from "../support/lab.ts";
import { readPaper } from "../support/panel-read.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const PARAGRAPH =
  "At first we read all of it. We counted the reports, and then the cases. 症例を数えた。";
const [COUNTED, TWO] = ["We counted", "Two of us counted"];
const [READ, EACH] = ["we read all of it", "each of us read all of it"];

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));

describe("a wording that the panel asks for", () => {
  let app: RunningApp;
  let lab: Lab;
  /** The record of the reading. */
  let record: string;
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const button = (name: string) => app.page.getByRole("button", { name, exact: true });
  /** The same, once it can be pressed: the page reads the records again as the person comes to it. */
  const free = (name: string) =>
    app.page.locator("button:not([aria-disabled=true])").and(button(name));
  const says = (words: string | RegExp) => app.page.getByText(words).first().waitFor(LONG);
  const inText = () => readFileSync(join(lab.folder, "manuscript/main.md"), "utf8");
  const inRecord = () => readFileSync(record, "utf8");

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    lab = await Lab.open();
    lab.write(PARAGRAPH);
    const major = (finding: string, old: string, now: string) => ({
      ...{ severity: "major", finding },
      edits: [{ old, new: now }],
    });
    lab.finds(
      major("Say who counted.", COUNTED, TWO),
      major("Say who read.", READ, EACH),
      major("Say how often.", "They were asked twice", "They were asked once"),
    );
    const engine = startPinnedEngine();
    ({ file: record } = await readPaper(lab, engine));
    await engine.stop();
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await button("Review panel").click(LONG);
    await app.page.getByLabel(/^Folder of the paper/).fill(lab.folder);
    await button("Show what they wrote").click(LONG);
    await free(`Accept: ${TWO}`).waitFor(LONG);
  }, LONGER);
  after(async () => {
    await app?.crash();
    if (was === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = was;
    lab?.close();
    rmSync(settings, { recursive: true, force: true });
  });

  test(
    "is shown in its paragraph, struck through and underlined, and can be read",
    LONG,
    async () => {
      const change = app.page.locator("article.change", { has: button(`Accept: ${TWO}`) });
      const text = change.locator(".changed");
      assert.match(await text.innerText(), /^At first we read all of it\..*症例を数えた。$/s);
      const line = (tag: string) =>
        text.locator(tag).evaluate((one) => getComputedStyle(one).textDecorationLine);
      assert.deepEqual([await line("del"), await line("ins")], ["line-through", "underline"]);
      await says("This cannot be put in the text from here.");
      for (const [width, height] of [
        [1100, 780],
        [640, 700],
      ] as const) {
        await app.page.setViewportSize({ width, height });
        await readable(app.page, `the wordings, ${width} pixels wide`);
        await fits(app.page, width, "the wordings");
      }
      assert.ok(inText().includes(PARAGRAPH), "nothing is written by being shown");
    },
  );

  test("leads to its words in the text, in the project it opens for that", LONG, async () => {
    const change = app.page.locator("article.change", { has: button(`Accept: ${TWO}`) });
    await change.getByRole("button", { name: "Open this paper, and see it in the text" }).click();
    await app.page.locator(".cm-content").waitFor(LONG);
    await app.page.waitForFunction(
      (words) => document.getSelection()?.toString() === words,
      COUNTED,
      LONG,
    );
    await button("Review panel").click();
    // It is the project that is open now.
    await change.getByRole("button", { name: "See it in the text", exact: true }).waitFor(LONG);
  });

  test("once it is accepted, it is in the file and in the reader's record", LONG, async () => {
    await free(`Accept: ${TWO}`).click(LONG);
    await says(/^The change is in the text and saved/);
    assert.ok(inText().includes(PARAGRAPH.replace(COUNTED, TWO)), inText());
    assert.match(inRecord(), /resolution:/);
    // The page reads the record again by itself, and the other one goes where it was.
    await says("What was done:");
    await button(`Accept: ${EACH}`).waitFor(LONG);
  });

  test("once it is undone in the text, it is not said to be there", LONG, async () => {
    const said = app.page.getByText(/^The change is in the text and saved/);
    await button("See it in the text").first().click();
    await app.page.locator(".cm-content").waitFor(LONG);
    await app.page.waitForFunction(
      (words) => document.getSelection()?.toString() === words,
      TWO,
      LONG,
    );
    await app.page.keyboard.press("Control+z");
    await app.page.keyboard.press("Control+s");
    await says("All of this text is saved.");
    assert.ok(inText().includes(PARAGRAPH), inText());
    await button("Review panel").click();
    await button(`Accept: ${EACH}`).waitFor(LONG);
    await said.waitFor({ state: "detached", ...LONG });
    // Its point keeps the answer, until the person takes that back.
    await says("What was done:");
    await says(/^This point has its answer/);
  });

  test("once it is refused, nothing is written and its point is open", LONG, async () => {
    const [text, held] = [inText(), inRecord()];
    await free(`Refuse: ${EACH}`).click(LONG);
    await says(/^You refused this wording\. Nothing was written/);
    assert.deepEqual([inText(), inRecord()], [text, held]);
    await button("Answer this point: Say who read.").waitFor(LONG);
    // What the app reads by itself after that has ended by then, so that the folder can go.
    await button("Read it again").click();
    const reading = app.page.getByText("The engine is reading what they wrote.");
    await reading.waitFor();
    await reading.waitFor({ state: "detached", ...LONG });
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
