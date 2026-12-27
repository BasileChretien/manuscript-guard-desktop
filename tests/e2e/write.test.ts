// The page where the paper is written, in the built app: what a person types reaches the file when they
// save it, and nothing that somebody typed is lost to a co-author or to a crash.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { alive, RunningApp, until } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { ownFolder } from "../support/own-folder.ts";
import { readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
/** For one step, so that a test that fails says at which. */
const STEP = 30_000;
const MAIN = "manuscript/main.md";
const FIRST = "# 結果\r\n\r\nOf 120 patients, most improved.\r\n";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const manuscript = join(folder, "manuscript", "main.md");

describe("the page for writing", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  /** "Save" is also in the name of each file that is not saved. */
  const press = (name: string) => app.page.getByRole("button", { name, exact: true }).click();
  const heading = (name: RegExp | string) => app.page.getByRole("heading", { name });
  const text = () => app.page.getByRole("textbox", { name: `The text of ${MAIN}` });
  const says = (what: RegExp) => app.page.getByText(what).first().waitFor();
  const inFile = () => readFileSync(manuscript, "utf8");
  const SAVED = /^All of this text is saved/;
  const UNSAVED = /^Not saved yet/;

  async function start() {
    app = await RunningApp.start();
    app.page.setDefaultTimeout(STEP);
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
  }

  async function open() {
    await press("Your project");
    await app.page.getByLabel(/^The project’s folder/).fill(folder);
    await press("Open the project");
    await app.page.getByRole("button", { name: "Write", exact: true }).waitFor(LONG);
  }

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    writeFileSync(
      join(folder, "paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: drafting\n",
    );
    mkdirSync(join(folder, "manuscript"));
    writeFileSync(manuscript, FIRST);
    await start();
    await heading(/ready/i).waitFor(LONG);
    await open();
  }, LONG);
  after(async () => {
    await app?.crash();
    if (kept === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = kept;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test(
    "what is typed is in the file once it is saved, and the rest is as it was",
    LONG,
    async () => {
      await press("Write");
      await text().waitFor(LONG);
      await says(SAVED);
      await readable(app.page, "a text that is saved");
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.insertText("女性は半数。");
      await says(UNSAVED);
      await readable(app.page, "a text that is not saved");
      assert.equal(inFile(), FIRST);
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), `${FIRST}女性は半数。`);
      // The app hears of its own save, and takes it for nobody else's.
      await new Promise((resolve) => setTimeout(resolve, 4000));
      assert.equal(await app.page.getByText(/^This file was changed outside/).count(), 0);
    },
  );

  test(
    "a change from outside is shown, and with unsaved text the person chooses",
    LONG,
    async () => {
      writeFileSync(manuscript, "# 結果\n\nOf 120 patients, most improved.\n");
      await says(/^This file was changed outside the app\. You had nothing unsaved/);
      await press("Show what changed");
      await readable(app.page, "what somebody else changed");
      await press("I have seen it");
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.insertText("Mine.\n");
      await says(UNSAVED);
      const theirs = "# 結果\n\nOf 121 patients, most improved.\n";
      writeFileSync(manuscript, theirs);
      await says(/^This file was changed outside the app while you had text/);
      // Nothing goes over it, whatever is pressed.
      await app.page.keyboard.press("Control+s");
      assert.equal(inFile(), theirs);
      await press("See the two versions");
      await heading("Two versions of this text").waitFor();
      await readable(app.page, "two versions of a text");
      const places = app.page.getByRole("radiogroup");
      assert.equal(await places.count(), 2);
      await places.nth(0).getByText("What the file says").click();
      await places.nth(1).getByText("What you typed").click();
      await readable(app.page, "two versions with a choice at each place");
      await press("Take what I chose");
      await says(UNSAVED);
      await press("Save");
      await says(SAVED);
      assert.equal(inFile(), `${theirs}Mine.\n`);
      await says(/^2 versions kept for you/);
    },
  );

  test(
    "what is typed right before the window is closed is there when the app starts again",
    LONG,
    async () => {
      // The page asks for this once it was told that the window closes, and for nothing else.
      await app.page.evaluate("window.__TAURI_INTERNALS__.invoke('closing_done')");
      await text().click();
      await app.page.keyboard.press("Control+End");
      const close = await app.readyToClose();
      const engine = app.engine();
      assert.notEqual(engine.length, 0);
      await app.page.keyboard.insertText("The last words.\n");
      await close();
      assert.deepEqual(alive(engine), []);
      assert.doesNotMatch(inFile(), /The last words/);
      await start();
      await app.page.getByRole("button", { name: "Your project" }).first().waitFor(LONG);
      await open();
      await press("Go to the text");
      await heading("Text you had not saved").waitFor(LONG);
      await press("Take back all I typed");
      await says(UNSAVED);
      await press("Save");
      await says(SAVED);
      assert.match(inFile(), /Mine\.\nThe last words\.\n$/);
    },
  );

  test(
    "after a crash the text is there, and a co-author's version is not lost to it",
    LONG,
    async () => {
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.insertText("Typed before the crash.\n");
      await says(UNSAVED);
      const copies =
        "window.__TAURI_INTERNALS__.invoke('unsaved_held').then((one) => one.copies.length)";
      await until(
        "a copy is made",
        async () => (await app.page.evaluate(copies)) === 1 || undefined,
      );
      await app.crash();
      const theirs = "# 結果\n\nTheirs.\n";
      writeFileSync(manuscript, theirs);
      // Another program has the copy as the app starts, and for longer than the app waits by itself.
      const unsaved = join(ownFolder(settings), "unsaved");
      const [copy = "", ...others] = readdirSync(unsaved);
      assert.deepEqual(others, []);
      const letGo = await holding(join(unsaved, copy));
      try {
        await start();
        await app.page.getByRole("button", { name: "Your project" }).first().waitFor(LONG);
        await open();
        await press("Write");
        await says(/because another program has it open/);
        await readable(app.page, "a copy that another program has");
        assert.equal(await app.page.getByRole("textbox").count(), 0);
      } finally {
        await letGo();
      }
      await press("Look again");
      await heading("Text you had not saved, and a file that changed since").waitFor(LONG);
      await press("Back to the project");
      await says(/^Not all of the text is saved/);
      await readable(app.page, "a project with text from before a crash");
      await press("Go to the text");
      await heading("Text you had not saved, and a file that changed since").waitFor(LONG);
      await readable(app.page, "text from before a crash");
      assert.equal(inFile(), theirs);
      // The file goes for a while, as in a folder that is synced, and the person types on.
      rmSync(manuscript);
      await says(/^This file is no longer there/);
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.insertText("And typed on. ");
      const again = app.page.getByRole("button", { name: "Look again" });
      const both = app.page.getByRole("button", { name: "See the two versions" });
      const synced = await holding(manuscript, `${theirs}And more of theirs.\n`);
      try {
        await says(/and it cannot be read as it is now/);
        // They are where they were, and what they type next is in the text.
        await app.page.keyboard.insertText("Still here.\n");
        assert.match(await text().innerText(), /And typed on\. Still here\./);
        await again.click();
        await says(/^The app has looked again/);
        await readable(app.page, "a file that still cannot be read");
      } finally {
        await synced();
      }
      await until("the file is read", async () => {
        // The app may have heard of it already.
        if (await again.isVisible()) await again.click({ timeout: 1000 }).catch(() => {});
        return (await both.isVisible()) || undefined;
      });
      assert.match(await text().innerText(), /And typed on\. Still here\./);
      await both.click();
      await heading("Two versions of this text").waitFor();
      await press("Take all I typed");
      await says(UNSAVED);
      assert.match(await text().innerText(), /Typed before the crash\./);
      await press("Save");
      await says(SAVED);
      assert.match(
        inFile(),
        /The last words\.\nTyped before the crash\.\nAnd typed on\. Still here\.\n$/,
      );
      await says(/^3 versions kept for you/);
      await until(
        "the copy goes",
        async () => (await app.page.evaluate(copies)) === 0 || undefined,
      );
    },
  );

  test("a page that stands still keeps no window open", LONG, async () => {
    await app.page.evaluate("setTimeout(() => { for (;;); }) && null");
    await app.close();
  });

  test("no page of it broke a rule of the window", () => assert.deepEqual(faults, []));
});
