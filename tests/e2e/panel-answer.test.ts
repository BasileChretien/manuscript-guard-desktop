// An answer to a point of the review panel, in the built app: what is typed is there after the app has
// crashed, in the form, and once it is saved nothing of it is kept. Nor is anything of one that was thrown
// away while another program had it.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { RunningApp, until } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { Lab } from "../support/lab.ts";
import { ownFolder } from "../support/own-folder.ts";
import { readPaper } from "../support/panel-read.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const WHY = "It is in the protocol. 計画書にあります。";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const kept = join(ownFolder(settings), "panel-answers");
const held = () => (existsSync(kept) ? readdirSync(kept) : []);
/** What is kept in it, once the app is not writing it. */
const wordsOf = (copy: string) =>
  until(`${copy} can be read`, () => {
    try {
      return readFileSync(join(kept, copy), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EBUSY") throw error;
    }
  });

describe("an answer to a point of the panel", () => {
  let app: RunningApp;
  let lab: Lab;
  /** The record of the reading. */
  let file: string;
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) =>
    app.page.getByRole("button", { name, exact: typeof name === "string" }).click(LONG);
  const form = () => app.page.getByRole("form", { name: "Your answer to: Say what was counted." });

  /** The app, with what the panel's readers wrote of the paper. */
  async function begin() {
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await press("Review panel");
    await app.page.getByLabel(/^Folder of the paper/).fill(lab.folder);
    await press("Show what they wrote");
    await app.page.getByText(/^1 round was read/).waitFor(LONG);
  }

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    lab = await Lab.open();
    lab.authors({ given: "Ada", family: "Example", orcid: "0000-0002-1825-0097" });
    const engine = startPinnedEngine();
    ({ file } = await readPaper(lab, engine));
    await engine.stop();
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
    "one that is thrown away while a backup has it goes once it can, though another is typed",
    LONG,
    async () => {
      const types = async (words: string) => {
        await press(/^Answer this point/);
        await form().getByText("I changed the text").click();
        await form().getByLabel("What was done").fill(words);
      };
      const throwsAway = async () => {
        await form().getByRole("button", { name: "Cancel" }).click();
        await press("Throw it away");
      };
      await types("This is to go. 捨てる");
      await until("what was typed is kept", () => held().length === 1 || undefined);
      const [copy = ""] = held();
      const letGo = await holding(join(kept, copy));
      try {
        await throwsAway();
        await app.page
          .getByText(/^What you typed for these points is saved or thrown away, and could not/)
          .waitFor(LONG);
        await readable(app.page, "an answer that could not be removed");
        assert.deepEqual(held(), [copy]);
        await types("Another.");
        await app.page
          .getByText(/^Words you typed for a point, and saved or threw away since, could not/)
          .waitFor(LONG);
        await until("both are there", () => held().length === 2 || undefined);
      } finally {
        await letGo();
      }
      // Nobody does anything.
      await until("the first is gone", () => !held().includes(copy) || undefined);
      const [left = ""] = held();
      assert.match(await wordsOf(left), /Another\./);
      const said = app.page.getByText(/could not be removed/);
      await said.waitFor({ ...LONG, state: "detached" });
      await throwsAway();
      await until("nothing is kept any more", () => held().length === 0 || undefined);
    },
  );

  test(
    "what is typed is in the form again after a crash, but for who decides",
    LONGER,
    async () => {
      await press(/^Answer this point/);
      await form().getByText("I leave it as it is").click();
      await form()
        .getByRole("button", { name: /Who decides this/ })
        .click(LONG);
      await app.page.getByRole("option", { name: "Ada Example" }).click();
      await form().getByLabel("Why it is left as it is").fill(WHY);
      await until("what was typed is kept", () => held().length === 1 || undefined);
      const [copy = ""] = held();
      assert.doesNotMatch(await wordsOf(copy), /0000-0002-1825-0097|Ada/);
      await app.crash();
      await begin();
      await app.page.getByText(/^What you typed for 1 point before the app was closed/).waitFor();
      assert.equal(await form().getByLabel("Why it is left as it is").inputValue(), WHY);
      const who = form().getByRole("button", { name: /Who decides this/ });
      await who.waitFor(LONG);
      assert.equal(await who.innerText(), "Choose one");
      for (const [width, height] of [
        [1100, 780],
        [640, 700],
      ] as const) {
        await app.page.setViewportSize({ width, height });
        const cancel = form().getByRole("button", { name: "Cancel" });
        const high = async () => Math.round((await cancel.boundingBox())?.height ?? 0);
        const before = await high();
        await cancel.click();
        await form().getByText("What you typed for this point is not saved.").waitFor();
        assert.equal(await high(), before, "the question stretches no button");
        await readable(app.page, `an answer that is to go, ${width} pixels wide`);
        await fits(app.page, width, "an answer that is to go");
        await press("Go on writing");
      }
      assert.doesNotMatch(readFileSync(file, "utf8"), /計画書/);
    },
  );

  test("once it is saved, nothing of it is kept", LONG, async () => {
    await form()
      .getByRole("button", { name: /Who decides this/ })
      .click(LONG);
    await app.page.getByRole("option", { name: "Ada Example" }).click();
    await form().getByRole("button", { name: "Save the answer" }).click();
    await app.page.getByText("Your answer is in the reader’s record.").waitFor(LONG);
    assert.match(readFileSync(file, "utf8"), /overridden_by: Ada Example/);
    await until("the copy is gone", () => held().length === 0 || undefined);
    // What the app reads by itself after an answer has ended by then, so that the folder can go.
    await press("Read it again");
    const reading = app.page.getByText("The engine is reading what they wrote.");
    await reading.waitFor();
    await reading.waitFor({ state: "detached", ...LONG });
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
