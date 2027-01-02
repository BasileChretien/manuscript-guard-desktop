// The page "Send it" in the built app: an author approves what was built and signs what needs it, a pack
// is made from the app alone, its list of files is the folder's, and once a word of the paper is changed
// all of these are said to be of an earlier version.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { APP_HAS_PANDOC } from "../support/pandoc.ts";
import { fits, readable } from "../support/readable.ts";
import { readyPaper, SENTENCE } from "../support/ready-paper.ts";

const LONG = { timeout: 180_000 };
/** Several of the engine's commands one after the other. Each wait ends before, and so says which. */
const LONGER = { timeout: 420_000 };

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
/** Its name is long and has no place to break, as many a person's has. */
const folder = mkdtempSync(join(tmpdir(), "manuscript_guard_a_paper_that_has_a_long_name_論文-"));
const manuscript = join(folder, "manuscript", "main.md");
const packed = join(folder, "build", "submission");

describe("the page where a paper is made ready to be sent", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click();
  const says = (what: string | RegExp) => app.page.getByText(what).first().waitFor(LONG);
  const line = () => app.page.getByRole("region", { name: "Approvals and sign-offs" });
  /** The person says who they are, in this form, and presses its button. */
  const gives = async (form: string | RegExp, name: string, button: string) => {
    const one = line().getByRole("form", { name: form });
    await one.getByRole("button", { name: /Who are you/ }).click(LONG);
    await app.page.getByRole("option", { name }).click();
    await one.getByRole("button", { name: button }).click();
  };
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
    await readyPaper(folder, { toAssent: true });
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

  test("it says that the app sends nothing, and everyone can read it", LONG, async () => {
    await says(/The app sends nothing to a journal/);
    await says("There is no pack.");
    await looksRight("the page before a pack is made");
  });

  test("an author approves what was built, and signs what needs it, in their own name", {
    ...LONGER,
    skip: !APP_HAS_PANDOC,
  }, async () => {
    // Nothing is built, so there is nothing to have read.
    await says(/^There is no document of this version to read/);
    assert.equal(await line().getByRole("form", { name: "Approve this version" }).count(), 0);
    await press("Build the paper");
    await app.page.getByRole("button", { name: "Build it" }).click(LONG);
    await app.page.getByRole("button", { name: /^Open/ }).first().waitFor(LONG);
    await press(/^Back/);
    await app.page.getByRole("button", { name: "Send it" }).click(LONG);
    await says("It is of this version.");
    await looksRight("the page before anybody approved");
    const kept = join(folder, "approvals");
    assert.equal(existsSync(kept), false);

    await gives(
      "Approve this version",
      "Ada Example",
      "I have read this version, and it may be sent",
    );
    await says(/1 of 2 authors have approved the paper as it is\. 0 of 1 thing/);
    await gives(/^Signature 1/, "Ada Example", "I accept this");
    await says(/1 of 1 thing that needs a signature is signed\./);
    const files = readdirSync(kept, { recursive: true, encoding: "utf8" });
    assert.equal(files.filter((one) => one.endsWith(".yaml")).length, 2, files.join());
    await looksRight("the page once one approved and signed");
  });

  test("a pack is made, its files are the folder's, and it is old once a word is changed", {
    ...LONGER,
    skip: !APP_HAS_PANDOC,
  }, async () => {
    await press("Make the pack");
    await says(/^The pack is made\. Read what is in it before you send it\./);
    // What is in it is asked of its folder, once it is made.
    await says(
      "The pack that is there passed its checks, and the engine finds no change in the paper since.",
    );
    const list = app.page.getByRole("list", { name: "What is in the pack" });
    const listed = await list.locator("[data-from=engine]").allTextContents();
    const files = readdirSync(packed, { recursive: true, encoding: "utf8" })
      .filter((one) => statSync(join(packed, one)).isFile())
      .map((one) => one.replaceAll("\\", "/"));
    assert.ok(files.includes("manuscript.docx"), files.join());
    assert.deepEqual(listed.flatMap((one) => one.split(", ")).toSorted(), files.toSorted());
    await looksRight("the page with a pack");

    // Somebody changes a word in another program.
    const text = readFileSync(manuscript, "utf8");
    writeFileSync(manuscript, text.replace(SENTENCE, "They are not very old."));
    await says("The paper has changed since the pack was made. What has changed:");
    await says("the manuscript's text");
    await says(/^To make again/);
    await says("They approved an earlier version of the paper, not this one.");
    // Nobody has read it as it is now, so there is no new one, and the one of before is as it was.
    const before = readFileSync(join(packed, "MANIFEST.yaml"), "utf8");
    await press("Make the pack");
    await says("No new pack was made, and the one of before is still there. Why is said below.");
    await looksRight("the page where no pack was made");
    assert.equal(readFileSync(join(packed, "MANIFEST.yaml"), "utf8"), before);

    // Somebody takes the whole of it away, and the page does not go by what it made itself.
    rmSync(packed, { recursive: true });
    await press("Look at the folder again");
    await says("There is no pack.");
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
