// The covering letter in the built app: it is begun by a press, written where the paper is written, a
// number that was only typed in it stops the pack, and it goes in the pack once nothing does.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { ASKED, filled, goesToTheJournal, LETTER } from "../support/letter-journal.ts";
import { APP_HAS_PANDOC } from "../support/pandoc.ts";
import { fits, readable } from "../support/readable.ts";
import { readyPaper } from "../support/ready-paper.ts";

/** Each step is some of the engine's commands one after the other. */
const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const path = join(folder, LETTER);

describe("the covering letter", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string) => app.page.getByRole("button", { name, exact: true }).click(LONG);
  const line = () => app.page.getByRole("region", { name: "The covering letter" });
  const says = (what: string | RegExp) => line().getByText(what).first().waitFor(LONG);
  const text = () => app.page.getByRole("textbox", { name: `The text of ${LETTER}` });
  const inFile = () => readFileSync(path, "utf8");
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

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    await readyPaper(folder);
    goesToTheJournal(folder);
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
  }, LONG);
  after(async () => {
    await app?.crash();
    if (kept === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = kept;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("there is none until the person has one begun, with its gaps listed", LONGER, async () => {
    await says(/There is none\./);
    await says("An invented journal");
    assert.ok(!existsSync(path));
    await looksRight("the line with no letter");
    await press("Begin the letter");
    await says(/2 things in it stop the pack/);
    assert.equal(inFile().match(/\[TO BE WRITTEN: /g)?.length, 2);
    await looksRight("the line with a letter that was begun");
  });

  test("a number that was only typed in it stops the pack once it is saved", LONGER, async () => {
    await press("Write the letter");
    await text().waitFor(LONG);
    await says(ASKED.quote);
    await app.page.getByText("The live checks do not read the covering letter.").waitFor(LONG);
    const begun = inFile();
    await text().click();
    await app.page.keyboard.press("Control+a");
    await app.page.keyboard.insertText(filled(begun, "We saw 4711 people."));
    await says(/^You typed something in the letter that is not saved/);
    assert.equal(inFile(), begun);
    await looksRight("the letter where it is written");
    // The keyboard leaves the text, and comes back to it.
    const isInText = () => text().evaluate((one) => one.matches(":focus"));
    await app.page.keyboard.press("Tab");
    assert.equal(await isInText(), false);
    await app.page.keyboard.press("Shift+Tab");
    assert.equal(await isInText(), true);
    await app.page.keyboard.press("Control+s");
    await says(/1 thing in it stops the pack/);
    assert.match(inFile(), /We saw 4711 people\./);
  });

  test("with a result of the paper instead nothing stops it, and it is in the pack", {
    ...LONGER,
    skip: !APP_HAS_PANDOC,
  }, async () => {
    const typed = inFile();
    await text().click();
    await app.page.keyboard.press("Control+a");
    await app.page.keyboard.insertText(
      typed.replace("We saw 4711 people.", "Their mean age was {{results.age.mean}} years."),
    );
    await app.page.keyboard.press("Control+s");
    await says(/Nothing in it stops the pack/);
    await press("Back to “Send it”");
    await says(/Nothing in it stops the pack/);
    await looksRight("the line with a letter that is done");
    await press("Make the pack");
    await app.page.getByText(/^The pack is made\. Read what is in it/).waitFor(LONG);
    const list = app.page.getByRole("list", { name: "What is in the pack" });
    assert.match((await list.allInnerTexts()).join(), /covering-letter[^/\s,]*\.docx/);
  });

  test("once the paper goes to another journal, the letter that is open is said to be an earlier one", {
    ...LONGER,
    skip: !APP_HAS_PANDOC,
  }, async () => {
    await press("Write the letter");
    await text().waitFor(LONG);
    const before = inFile();
    const paper = join(folder, "paper.yaml");
    const named = readFileSync(paper, "utf8");
    const other = named.replace("target_journal: demo-journal", "target_journal: another-journal");
    assert.notEqual(other, named);
    writeFileSync(paper, other);
    await app.page.getByText(/^This is no longer the letter of the next submission/).waitFor(LONG);
    await says(/^What the engine says is of the letter of the next submission/);
    await app.page.getByText("Nothing more is saved in this file.").waitFor(LONG);
    await looksRight("the letter of an earlier submission");
    assert.equal(inFile(), before);
    await press("Back to “Send it”");
    await says(/There is none\./);
    // It says "Save and make the pack" where something of the text is in no file.
    await app.page.getByRole("button", { name: "Make the pack", exact: true }).waitFor(LONG);
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
