// The page where the paper is written, in the built app: what a person types reaches the file when they
// save it, and nothing that somebody typed is lost to a co-author or to a crash.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { analysed } from "../support/analysis.ts";
import { alive, RunningApp, until } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { ownFolder } from "../support/own-folder.ts";
import { readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
/** For one step, so that a test that fails says at which. */
const STEP = 30_000;
const MAIN = "manuscript/main.md";
/** The window as the app opens it (`tauri.conf.json`), and a lower one, as on a small screen. */
const AS_OPENED = { width: 1100, height: 780 };
const LOWER = { width: 1008, height: 750 };
const FIRST = "# 結果\r\n\r\nOf 120 patients, most improved.\r\n";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const manuscript = join(folder, "manuscript", "main.md");

describe("the page for writing", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  /** What was found in the text, beside it. */
  const found = () => app.page.getByRole("region", { name: "Findings in this text" });
  const saying = (what: RegExp) => found().getByRole("listitem").filter({ hasText: what });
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
    "a number is found as it is typed, while a word is written with an input method",
    LONG,
    async () => {
      await found()
        .getByText(/^The live checks read your numbers/)
        .waitFor();
      await saying(/'120'/).waitFor();
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.insertText("Of 4711 more,");
      // Its finding comes while the word is being written, and more than once.
      const input = await app.page.context().newCDPSession(app.page);
      for (const step of ["ｓ", "さ", "さい", "歳"]) {
        const [selectionStart, selectionEnd] = [step.length, step.length];
        await input.send("Input.imeSetComposition", { text: step, selectionStart, selectionEnd });
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      await saying(/'4711'/).waitFor();
      assert.equal(inFile(), `${FIRST}女性は半数。`);
      await input.send("Input.insertText", { text: "歳" });
      await input.detach();
      assert.match(await text().innerText(), /女性は半数。Of 4711 more,歳$/);
      const underlined = () => text().locator(".cm-found").allInnerTexts();
      // The whole check has the heading too, once it has ended: it is in Japanese.
      await until("each is underlined", async () =>
        /^(# 結果,)?120,4711$/.test((await underlined()).join()) ? true : undefined,
      );
      await readable(app.page, "a text with what was found in it");
    },
  );

  test("F8 leads from one to the next, and a button to its own", LONG, async () => {
    // Of the whole check, so that nothing comes in between.
    await saying(/script the gates do not read/).waitFor(LONG);
    await app.page.keyboard.press("Control+Home");
    for (const says of [
      /^Finding 1 of 3\..*Han/,
      /^Finding 2 of 3\..*120/,
      /^Finding 3 of 3\..*4711/,
    ]) {
      await app.page.keyboard.press("F8");
      await found().getByText(says).waitFor();
    }
    // The list is drawn after what the person waits for.
    const current = found().locator("li[aria-current=true]").filter({ hasText: "'4711'" });
    await current.waitFor();
    // The last of the three is far down in the list, which follows the person to it.
    await until("it is in view in the list", async () => {
      const [list, one] = [await found().boundingBox(), await current.boundingBox()];
      return (list && one && one.y >= list.y - 1 && one.y < list.y + list.height) || undefined;
    });
    await saying(/'120'/).getByRole("button", { name: "Go to it in the text" }).click();
    // Beside the text, and not under it where nobody sees it.
    const [panel, sheet] = [await found().boundingBox(), await text().boundingBox()];
    assert.ok(panel && sheet && panel.x >= sheet.x + sheet.width, JSON.stringify({ panel, sheet }));
    // The person is there, and goes on from it.
    await app.page.keyboard.insertText("over ");
    assert.match(await text().innerText(), /Of over 120 patients/);
    await readable(app.page, "a text with the finding the cursor is at");
  });

  test("after a save the whole check says the rest, once", LONG, async () => {
    await app.page.keyboard.press("Control+s");
    await says(SAVED);
    await found()
      .getByText(/^This is from before the last change/)
      .waitFor();
    await found()
      .getByText(/^This is from before/)
      .waitFor({ ...LONG, state: "hidden" });
    // What both find is there once.
    assert.equal(await saying(/'120'/).count(), 1);
    assert.equal(await saying(/'4711'/).count(), 1);
    await readable(app.page, "a text with what the whole check found");
    // As it was, for what comes after.
    writeFileSync(manuscript, `${FIRST}女性は半数。`);
    await press("I have seen it");
  });

  test(
    "a result and a work are shown as the reader will see them, and stay codes in the file",
    LONG,
    async () => {
      await analysed(folder);
      const given = `${FIRST}Aged {{results.age.mean}} years [@smith2020], from {{results.ror.ci_low}}.\r\n`;
      writeFileSync(manuscript, given);
      const value = (says: string) => text().locator(".cm-value").filter({ hasText: says });
      await value("63.4").waitFor();
      await value("Smith and Ito, 2020").waitFor();
      assert.match(
        await text().innerText(),
        /Aged 63\.4 years \[Smith and Ito, 2020\], from 2\.10\./,
      );
      const [save, card] = [
        app.page.getByRole("button", { name: "Save", exact: true }),
        app.page.locator(".code-here"),
      ];
      const top = async () => Math.round((await save.boundingBox())?.y ?? -1);
      // The screen of the computer the tests run on may have no room for the window.
      const screen = await app.page.context().newCDPSession(app.page);
      const sized = (size: typeof LOWER) =>
        screen.send("Emulation.setDeviceMetricsOverride", {
          ...{ ...size, deviceScaleFactor: 0, mobile: false },
        });
      await sized(LOWER);
      await press("I have seen it");
      for (const size of [LOWER, AS_OPENED]) {
        await sized(size);
        await app.page.keyboard.press("Control+Home");
        await card.getByText(/./).first().waitFor({ state: "detached" });
        const before = await top();
        await value("63.4").click();
        await says(/^A value\. Unit: years\. It comes from results\/01_main\.json/);
        await value("2.10").click();
        await says(/^A value\. The low end of the interval of results\.ror\.point\./);
        // Nothing moves for what is said longest.
        assert.equal(await top(), before, JSON.stringify(size));
      }
      // Both are in view in the window as the app opens it.
      const scrolled = await app.page.evaluate(() => scrollY);
      for (const one of [save, card]) {
        const box = await one.boundingBox();
        assert.ok(box && scrolled + box.y + box.height <= AS_OPENED.height, JSON.stringify(box));
      }
      await screen.send("Emulation.clearDeviceMetricsOverride");
      await screen.detach();
      await readable(app.page, "a text with values, and the cursor on one");
      // A word is written with an input method right before it, and it is deleted whole.
      const input = await app.page.context().newCDPSession(app.page);
      await app.page.keyboard.press("Home");
      for (let at = 0; at < "Aged ".length; at++) await app.page.keyboard.press("ArrowRight");
      for (const step of ["ｙ", "や", "やく"]) {
        const [selectionStart, selectionEnd] = [step.length, step.length];
        await input.send("Input.imeSetComposition", { text: step, selectionStart, selectionEnd });
      }
      await input.send("Input.insertText", { text: "約" });
      await input.detach();
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), given.replace("{{", "約{{"));
      await app.page.keyboard.press("ArrowRight");
      await app.page.keyboard.press("Backspace");
      await value("63.4").waitFor({ state: "detached" });
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), given.replace("{{results.age.mean}}", "約"));
    },
  );

  test(
    "a result and a work are put in from the list that opens where they are typed",
    LONG,
    async () => {
      const given = inFile();
      const list = app.page.getByRole("listbox", { name: "What can be put here" });
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.type("From {{");
      await list.waitFor();
      await app.page.keyboard.type("63");
      await until(
        "one is left",
        async () => (await list.getByRole("option").count()) === 1 || undefined,
      );
      assert.match(await list.innerText(), /63\.4\s*results\.age\.mean\s*Unit: years/);
      await readable(app.page, "the list where a result is typed");
      await app.page.keyboard.press("Enter");
      await list.waitFor({ state: "detached" });
      await app.page.keyboard.type(", as before [@");
      await list.waitFor();
      // An author is found without a capital, and in capitals.
      await app.page.keyboard.type("ITO");
      await until(
        "one is left",
        async () => (await list.getByRole("option").count()) === 1 || undefined,
      );
      await list.getByRole("option").click();
      await app.page.keyboard.type("].");
      assert.match(await text().innerText(), /From 63\.4, as before \[Smith and Ito, 2020\]\.$/);
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), `${given}From {{results.age.mean}}, as before [@smith2020].`);
    },
  );

  test(
    "a number typed by hand becomes its result, and a citation gets a second work",
    LONG,
    async () => {
      const given = inFile();
      const dialog = app.page.getByRole("dialog");
      await text().click();
      await app.page.keyboard.press("Control+End");
      await app.page.keyboard.type(" Or 63.4");
      // A double-click selects what stands before its point alone.
      const number = await text().evaluate((element) => {
        const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let last: Node | null = null;
        while (words.nextNode())
          if (/ Or 63\.4$/.test(words.currentNode.nodeValue ?? "")) last = words.currentNode;
        if (!last) throw new Error("the number is not on the screen");
        const range = document.createRange();
        const at = (last.nodeValue ?? "").length - "63.4".length;
        range.setStart(last, at);
        range.setEnd(last, at + 1);
        const { x, y, width, height } = range.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      });
      await app.page.mouse.dblclick(number.x, number.y);
      await press("Put a result here");
      await dialog.getByText("It takes the place of “63.4”:").waitFor();
      // It is looked for by itself.
      await dialog.getByRole("option", { name: /results\.age\.mean/ }).waitFor();
      assert.equal(await dialog.getByRole("option").count(), 1);
      await readable(app.page, "the results to choose from");
      await app.page.keyboard.press("Enter");
      await dialog.waitFor({ state: "detached" });
      // The person is behind it, in the text.
      await app.page.keyboard.type(" [@smith2020]");
      await app.page.keyboard.press("ArrowLeft");
      await press("Cite a work");
      await dialog.getByRole("option").first().waitFor();
      await readable(app.page, "the works to choose from");
      await app.page.keyboard.type("muller");
      await app.page.keyboard.press("Enter");
      await dialog.waitFor({ state: "detached" });
      assert.match(
        await text().innerText(),
        / Or 63\.4 \[Smith and Ito, 2020; Müller et al\., 2021\]$/,
      );
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), `${given} Or {{results.age.mean}} [@smith2020; @tanaka2021]`);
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
      await until("the text is read again", async () =>
        (await found()
          .getByText(/^The live checks read/)
          .count()) > 0
          ? true
          : undefined,
      );
      await until(
        "the copy goes",
        async () => (await app.page.evaluate(copies)) === 0 || undefined,
      );
    },
  );

  // The app is built with a repair of CodeMirror (`scripts/codemirror-repair.ts`), and so is the page of
  // the editor's own tests: each by its own settings.
  test("in a long paper no line is lost to what an input method brings", LONG, async () => {
    const paragraphs = Array.from({ length: 70 }, (_, at) => `Plain words, the ${at}th time.\n`);
    // The last line that is not drawn is empty in one of these two.
    for (const paper of [paragraphs.join("\n"), paragraphs.toSpliced(60, 0, "").join("\n")]) {
      writeFileSync(manuscript, paper);
      await says(/^This file was changed outside the app\. You had nothing unsaved/);
      await press("I have seen it");
      await text().click();
      await app.page.keyboard.press("Control+End");
      const input = await app.page.context().newCDPSession(app.page);
      const word = { text: "ろ", selectionStart: 1, selectionEnd: 1 };
      await input.send("Input.imeSetComposition", word);
      await input.send("Input.insertText", { text: "論\n文" });
      await input.detach();
      await says(UNSAVED);
      await app.page.keyboard.press("Control+s");
      await says(SAVED);
      assert.equal(inFile(), `${paper}論\n文`);
    }
  });

  test("a page that stands still keeps no window open", LONG, async () => {
    await app.page.evaluate("setTimeout(() => { for (;;); }) && null");
    await app.close();
  });

  test("no page of it broke a rule of the window", () => assert.deepEqual(faults, []));
});
