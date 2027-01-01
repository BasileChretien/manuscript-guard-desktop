// The letter of a journal, in the built app: it is pasted, divided and put right, it is there after the
// app was closed, and once its points are in the round nothing of it is kept. Nor is one that was thrown
// away while another program had it.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp, until } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { LETTER } from "../support/journal-letter.ts";
import { ownFolder } from "../support/own-folder.ts";
import { readable } from "../support/readable.ts";

/** Several of the engine's commands one after the other. Each wait ends before, and so says which. */
const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const FIRST = "reviewer-1, point 1.1";

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const note = join(folder, "revision", "round-1.yaml");
const kept = join(ownFolder(settings), "letters");
const held = () => (existsSync(kept) ? readdirSync(kept) : []);

describe("the letter of the journal", () => {
  let app: RunningApp;
  const faults: string[] = [];
  const was = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const button = (name: string | RegExp) =>
    app.page.getByRole("button", { name, exact: typeof name === "string" });
  const press = (name: string | RegExp) => button(name).click(LONG);
  const says = (what: string | RegExp) => app.page.getByText(what).first().waitFor(LONG);

  /** The app at the page where the reviewers are answered. */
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
    await press("Answer the reviewers");
  }

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    writeFileSync(
      join(folder, "paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: design\n",
    );
    for (const one of ["manuscript", "literature"]) mkdirSync(join(folder, one));
    writeFileSync(join(folder, "literature", "references.bib"), "");
    writeFileSync(join(folder, "manuscript", "main.md"), "# Results\n\nWe counted.\n");
    await begin();
    await app.page.getByText(/^Yes, neither has changed since/).click(LONG);
    await press("Open the round");
    await says(/^Round 1 is open\./);
  }, LONGER);
  after(async () => {
    await app?.crash();
    if (was === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = was;
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("it is divided into points, and a point is split at a sentence", LONG, async () => {
    await press("Put the journal’s letter in round 1");
    await readable(app.page, "where the letter is pasted");
    await app.page.getByLabel("The text of the letter").fill(LETTER);
    await press("Divide this text");
    await says("4 points. 4 parts of the letter are no point. 2 places to look at.");
    await press(FIRST);
    await press("Split it");
    await press("Who was counted?");
    await button("reviewer-1, point 1.1b").waitFor();
    for (const [width, height] of [
      [1100, 780],
      [640, 700],
    ] as const) {
      await app.page.setViewportSize({ width, height });
      await readable(app.page, `the letter, ${width} pixels wide`);
      const wide = await app.page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(wide <= width, `${wide} at ${width}`);
    }
  });

  test("it is there as it was left after the app is closed at once", LONGER, async () => {
    await press("reviewer-1, point 1.2");
    const close = await app.readyToClose();
    await press("It is no point");
    // Before the app would keep it by itself.
    await close();
    assert.equal(held().length, 1);
    await begin();
    await says("4 points. 5 parts of the letter are no point. 2 places to look at.");
    await button("reviewer-1, point 1.1b").waitFor();
  });

  test("its points go in the round, and nothing of it is kept", LONGER, async () => {
    await press("Put the points in round 1");
    await says(/^4 points of the letter were added to round 1\./);
    await says("4 points: 0 answered, 0 refused by the checks, 4 not answered.");
    // Where the example stood, by its name, is now the reviewer's own point.
    const point = app.page.getByRole("region", { name: "Point 1.1 of reviewer-1", exact: true });
    await point.getByText("Define a case.", { exact: true }).waitFor(LONG);
    const written = readFileSync(note, "utf8");
    assert.match(written, /comment: Who was counted\?/);
    assert.match(written, /年齢の記載がありません。平均も示してください。/);
    assert.doesNotMatch(written, /Say how the ages were taken/);
    await until("the letter is gone", () => held().length === 0 || undefined);
  });

  test(
    "one that is thrown away while a backup has it goes once it can, though another is there",
    LONGER,
    async () => {
      const divide = async () => {
        await press("Put the journal’s letter in round 1");
        await app.page.getByLabel("The text of the letter").fill(LETTER);
        await press("Divide this text");
        await says(/^4 points\./);
      };
      await divide();
      const first = await until("the letter is kept", () => held()[0]);
      const letGo = await holding(join(kept, first));
      try {
        await press("Throw the letter away");
        await press("Yes, throw it away");
        await says(/^The letter could not be removed from this computer yet\./);
        await readable(app.page, "a letter that could not be removed");
        await divide();
        await until("the next one is kept", () => held().length === 2 || undefined);
        await says(/^The letter that was here before could not be removed/);
        await readable(app.page, "a letter beside one that could not be removed");
        // The app knows no more which of the two it was, and says that one is there all the same.
        const close = await app.readyToClose();
        await close();
        await begin();
        await says(/^An earlier copy could not be removed from this computer yet\./);
        await readable(app.page, "a letter beside an earlier copy");
        assert.equal(held().length, 2);
      } finally {
        await letGo();
      }
      // Nobody does anything.
      await until("the first one is gone", () => !held().includes(first) || undefined);
      assert.equal(held().length, 1);
      await app.page.getByText(/could not be removed/).waitFor({ ...LONG, state: "detached" });
      await press("Throw the letter away");
      await press("Yes, throw it away");
      await until("nothing is kept", () => held().length === 0 || undefined);
    },
  );

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
