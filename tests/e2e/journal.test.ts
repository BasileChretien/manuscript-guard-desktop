// The rules of the journal in the built app: a person says who they are and confirms one, gives one that
// the project lacks, and nothing is written of a rule that another program changed. A model reads the page on
// their yes, with the key they typed, and what it proposes is theirs to confirm.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { journalPaper, PROFILE } from "../support/journal-paper.ts";
import { forgetKey, forgetLeftKeys } from "../support/kept-key.ts";
import { Lab, VARIABLE } from "../support/lab.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const LONGEST = "The most words in the abstract";
const REFERENCES = "The most references";
const CITE = "Cite no more than 50 references.";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript_guard_a_paper_that_has_a_long_name_論文-"));
const profile = join(folder, PROFILE);

describe("the page of the journal's rules", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click(LONG);
  const row = (name: string) => app.page.locator("li.one-rule", { hasText: name });
  const says = (name: string, what: string | RegExp) =>
    row(name).getByText(what).first().waitFor(LONG);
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
    await forgetLeftKeys();
    await journalPaper(folder, `\n${CITE}\n`);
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

  test("its line says how many are not confirmed, and everyone can read it", LONGER, async () => {
    await app.page.getByText(/2 rules are not confirmed by anybody/).waitFor(LONG);
    await looksRight("the line of the journal");
    await press("See its rules");
    await says(LONGEST, "Abstracts should not exceed 300 words.");
    await looksRight("the rules of the journal");
  });

  test("a person confirms one in their own name, and not before they gave it", LONGER, async () => {
    const before = readFileSync(profile, "utf8");
    await press(`Confirm: ${LONGEST}`);
    await app.page.getByText("Give your name first.", { exact: false }).waitFor(LONG);
    assert.equal(readFileSync(profile, "utf8"), before);
    await app.page.getByRole("textbox", { name: "Your name" }).fill("Ada Example");
    await press(`Confirm, as Ada Example: ${LONGEST}`);
    await says(LONGEST, /^Ada Example confirmed it on/);
    assert.match(readFileSync(profile, "utf8"), /Ada Example/);
    // The button that was pressed is gone, and the person is still at the rule.
    assert.ok(await row(LONGEST).evaluate((one) => one.contains(document.activeElement)));
  });

  test("a rule that the project lacks is given with its words, and read back", LONGER, async () => {
    await app.page.locator("summary", { hasText: /^The text/ }).click(LONG);
    await press("Give the rule: The most tables");
    const form = app.page.getByRole("form", { name: "Give the rule: The most tables" });
    await form.getByRole("textbox", { name: "The rule" }).fill("5");
    await form
      .getByRole("textbox", { name: "The words of the page" })
      .fill("Include no more than four tables.");
    await looksRight("the rules with one being filled in");
    await press("Write the rule, as Ada Example: The most tables");
    // The page says four.
    await says("The most tables", /does not say 5/);
    await form.getByRole("textbox", { name: "The rule" }).fill("4");
    await press("Write the rule, as Ada Example: The most tables");
    await says("The most tables", /^Ada Example confirmed it on/);
    assert.match(readFileSync(profile, "utf8"), /tables: 4/);
  });

  test("what another program changes is shown as it is then", LONGER, async () => {
    const changed = readFileSync(profile, "utf8").replace(
      "abstract_words: 300",
      "abstract_words: 250",
    );
    writeFileSync(profile, changed);
    await says(LONGEST, "250");
    await says(LONGEST, /their word no longer counts/);
  });

  test("a model proposes a rule on a yes, and a person confirms it", LONGER, async () => {
    const lab = await Lab.open();
    const key = "invented-key-of-nobody";
    try {
      const entry = { rule: "limits.references", values: ["50"], quote: CITE };
      lab.replies.push({ role: "assistant", content: JSON.stringify({ rules: [entry] }) });
      const paper = join(folder, "paper.yaml");
      const service = `lab: {base_url: "${lab.address}", key_env: ${VARIABLE}}`;
      const named = `rounds_required: 1, models: [lab/a-model], providers: {${service}}`;
      writeFileSync(paper, readFileSync(paper, "utf8").replace("rounds_required: 1", named));

      await press("Choose a model");
      await press("Choose lab/a-model");
      await press("See what would be sent");
      await press("Add a key for lab");
      await app.page.getByLabel("Your key for lab").fill(key);
      await press("Keep this key");
      await app.page.getByText("Windows keeps your key.").waitFor(LONG);
      await looksRight("what a model would be sent of the journal's page");
      await press("Send the pages to be read");
      await app.page.getByRole("alertdialog").waitFor();
      await looksRight("the question before the pages are sent");
      await press("Not now");
      assert.equal(lab.calls.length, 0);
      await press("Send the pages to be read");
      await app.page.getByRole("button", { name: "Send it", exact: true }).click();
      await app.page.getByText(/^The model has answered\./).waitFor(LONG);
      assert.deepEqual(
        lab.calls.map((call) => call.key),
        [`Bearer ${key}`],
      );
      assert.doesNotMatch(await app.page.content(), /invented-key/);

      await says(REFERENCES, "Proposed by a model");
      await looksRight("what a model proposes");
      assert.doesNotMatch(readFileSync(profile, "utf8"), /references: 50/);
      await press(`Confirm the proposal, as Ada Example: ${REFERENCES}`);
      await says(REFERENCES, /^Ada Example confirmed it on/);
      assert.match(readFileSync(profile, "utf8"), /references: 50/);
    } finally {
      lab.close();
      // The key is of this test alone, and does not stay in Windows.
      forgetKey(lab.address);
    }
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
