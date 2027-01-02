// The reporting checklist in the built app: a guideline is fetched on the person's yes, its items are
// answered with words selected in the paper, each written on their yes, and nothing is written once the
// paper or the answer is another. The paper and the guideline are invented, and the guideline's publisher is
// a server on this computer.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { GUIDED, guided, type Publisher, publisher } from "../support/guided-paper.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const { NAME, LICENCE } = GUIDED;
const COUNTED = "We counted people who do not exist.";
const MEAN = "The mean age was 63.4 years.";
const REASON = "nobody took part: 誰も参加していない";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-項 5-")));
const MAIN = join(folder, "manuscript", "main.md");
const file = join(folder, GUIDED.ANSWERS);
const answers = () => (existsSync(file) ? readFileSync(file, "utf8") : "");

describe("the reporting checklist of a paper", () => {
  let app: RunningApp;
  let site: Publisher;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) =>
    app.page.getByRole("button", { name, exact: true }).click(LONG);
  const line = () => app.page.getByRole("region", { name: "The reporting checklist" });
  const sheet = () => app.page.getByRole("textbox", { name: "The text of manuscript/main.md" });
  const words = () => app.page.getByLabel("The words that do what it asks");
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
  /** They select this line of the paper, and answer the item they are at with it, up to the question. */
  const proposes = async (says: string) => {
    const its = sheet().locator(".cm-line", { hasText: says });
    await its.scrollIntoViewIfNeeded(LONG);
    // The editor has to know where it is scrolled to before it is clicked, as it does for any hand.
    await app.page.waitForTimeout(300);
    await its.click();
    for (const key of ["Home", "Shift+End"]) await app.page.keyboard.press(key);
    await press("Take the words selected in the paper");
    assert.equal(await words().inputValue(), says);
    await press("Answer with these words");
    await app.page.getByRole("button", { name: "Yes, write it" }).waitFor(LONG);
  };
  const isWritten = () => app.page.getByText("The answer is written.").waitFor(LONG);

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    site = await publisher();
    await guided(folder, site.address);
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
  }, LONGER);
  after(async () => {
    await app?.crash();
    await site?.close();
    if (was === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = was;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("the guideline is fetched on the yes, and not before", LONGER, async () => {
    await line()
      .getByText(/The items of 1 guideline are not on this computer/)
      .waitFor(LONG);
    await press(`Fetch it: ${NAME}`);
    await app.page.getByText(/Nothing of your paper is sent\.$/).waitFor(LONG);
    assert.deepEqual(site.asked, []);
    await looksRight("the question before a guideline is fetched");
    // SHOT fetching
    await press("Yes, fetch it");
    await app.page.getByText(`The items of ${NAME} are here, and can be answered.`).waitFor(LONG);
    assert.deepEqual(site.asked, ["GET /guideline.xml"]);
    await line().getByText("0 of 4 items are answered.").waitFor(LONG);
    await looksRight("the line of the checklist");
    assert.equal(answers(), "");
  });

  test("an item is answered with words selected in the paper, on the yes", LONGER, async () => {
    await press(`Answer its items: ${NAME}`);
    await app.page.getByText(LICENCE).waitFor(LONG);
    await app.page.getByText(GUIDED.ITEMS[0][2]).waitFor(LONG);
    await press(/^2b Main result/);
    await app.page.getByText(GUIDED.ITEMS[2][2]).waitFor(LONG);
    // As a reader sees it, once the app knows the number.
    await sheet().locator(".cm-line", { hasText: MEAN }).waitFor(LONG);
    await looksRight("the page of the checklist");
    await proposes(MEAN);
    assert.equal(answers(), "");
    await looksRight("the question before an answer is written");
    // SHOT asking
    await press("Yes, write it");
    await isWritten();
    await app.page.getByText("They stand under: Results").waitFor(LONG);
    assert.match(answers(), /where: Results\n\s+quote: The mean age was 63\.4 years\./);
    // SHOT written
    await looksRight("the page once an answer is written");
  });

  test("another is answered with why it does not apply, and taken back", LONGER, async () => {
    await press(/^3 Harms/);
    await app.page.getByLabel("Why it does not apply to this study").fill(REASON);
    await press("It does not apply");
    await press("Yes, write it");
    await app.page.getByText("It is written that it does not apply.").waitFor(LONG);
    assert.ok(answers().includes(REASON), answers());
    await press("Take the answer back");
    await press("Yes, take it back");
    await app.page.getByText("The answer is taken back.").waitFor(LONG);
    assert.ok(!answers().includes(REASON), answers());
  });

  test(
    "nothing is written once the paper is another, and it is shown as it is",
    LONGER,
    async () => {
      await press(/^2a Setting/);
      await proposes(COUNTED);
      const before = answers();
      writeFileSync(MAIN, readFileSync(MAIN, "utf8").replace("do not exist", "live in one town"));
      await app.page.getByText(/^Nothing was written\. The paper has changed/).waitFor(LONG);
      await app.page.getByRole("button", { name: "Yes, write it" }).waitFor({ state: "detached" });
      await sheet()
        .locator(".cm-line", { hasText: "We counted people who live in one town." })
        .waitFor(LONG);
      assert.equal(answers(), before);
      await looksRight("the page once the paper has changed");
      // SHOT changed
      await proposes("We counted people who live in one town.");
      await press("Yes, write it");
      await isWritten();
    },
  );

  test("nor is anything over an answer that somebody else gave meanwhile", LONGER, async () => {
    await press(/^3 Harms/);
    await app.page.getByLabel("Why it does not apply to this study").fill(REASON);
    await press("It does not apply");
    await app.page.getByRole("button", { name: "Yes, write it" }).waitFor(LONG);
    const theirs = `${answers().trimEnd()}\n  not_applicable: They said so themselves.\n`;
    writeFileSync(file, theirs);
    await app.page.getByText(/^Nothing was written\. The item, or the answer/).waitFor(LONG);
    await app.page.getByText("They said so themselves.").waitFor(LONG);
    assert.equal(answers(), theirs);
    await press("Back to “Send it”");
    await line().getByText("3 of 4 items are answered.").waitFor(LONG);
    await looksRight("the line with some items answered");
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
