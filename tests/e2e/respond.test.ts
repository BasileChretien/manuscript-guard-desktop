// The page where the reviewers are answered, in the built app: a round that is opened on it is on it, and
// it follows what somebody writes in the round's file.

import assert from "node:assert/strict";
import {
  cpSync,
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
import type { Locator } from "playwright-core";
import { RunningApp } from "../support/app.ts";
import { holding } from "../support/holding.ts";
import { ownFolder } from "../support/own-folder.ts";
import { APP_HAS_PANDOC, makeWordFile } from "../support/pandoc.ts";
import { fits, readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
/** Several of the engine's commands one after the other. Each wait ends before, and so says which. */
const LONGER = { timeout: 420_000 };
const TEXT = "# Methods\n\nA case was an adult.\n\n# Results\n\nWe counted.\n";
const REVISED = TEXT.replace("We counted.", "We counted each case twice.");
/** Enough of them that the list is longer than the window. */
const MORE = Array.from(
  { length: 30 },
  (_, at) => `Say more of table ${at + 1}, and why it is there.`,
);

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
/** Its name is long and has no place to break, as many a person's has. */
const folder = mkdtempSync(join(tmpdir(), "manuscript_guard_a_paper_that_has_a_long_name_論文-"));
/** The project as it was sent. */
const sent = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-sent-送-"));
const manuscript = join(folder, "manuscript", "main.md");
const revision = join(folder, "revision");
const note = join(revision, "round-1.yaml");

/** Waits until this is so on the disk. */
async function expectSoon(isSo: () => boolean, what: string): Promise<void> {
  for (let tries = 0; !isSo(); tries += 1) {
    assert.ok(tries < 300, what);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

describe("the page where the reviewers are answered", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click();
  const says = (what: string | RegExp) => app.page.getByText(what).first().waitFor(LONG);
  const point = (name: string) => app.page.getByRole("region", { name, exact: true });
  const inSight = async (what: Locator, height: number, called: string) => {
    const box = await what.boundingBox();
    const isIn = box !== null && box.y > -1 && box.y + box.height < height + 1;
    assert.ok(isIn, `${called}: ${JSON.stringify(box)}`);
  };

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    writeFileSync(
      join(folder, "paper.yaml"),
      // Past this stage a paper is not built before an analysis has given its results.
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: design\n",
    );
    for (const one of ["manuscript", "literature"]) mkdirSync(join(folder, one));
    // Nor is one built with no list of references, though it cites nothing.
    writeFileSync(join(folder, "literature", "references.bib"), "");
    writeFileSync(manuscript, TEXT);
    cpSync(folder, sent, { recursive: true });
    writeFileSync(manuscript, REVISED);
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
    await app.page.getByRole("heading", { name: /ready/i }).waitFor(LONG);
    await press("Your project");
    await app.page.getByLabel(/^The project’s folder/).fill(folder);
    await press("Open the project");
    await app.page.getByRole("button", { name: "Answer the reviewers" }).click(LONG);
  }, LONG);
  after(async () => {
    await app?.crash();
    if (kept === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = kept;
    for (const one of [settings, folder, sent]) rmSync(one, { recursive: true, force: true });
  });

  test("a round is opened on the page, from the project as it was sent", LONG, async () => {
    await says(/^There is no round of review in this project yet/);
    await app.page.getByText(/I have a copy of the whole project/).click();
    // A folder that holds no project is refused, and why is in sight.
    await app.page.setViewportSize({ width: 1100, height: 780 });
    const where = app.page.getByRole("textbox", { name: /^The folder of the project as it was/ });
    await where.fill(settings);
    await press("Open the round");
    await says(/^No round was opened\./);
    const why = app.page.getByText(/holds no paper\.yaml/);
    await inSight(why, 780, "why no round was opened");
    await where.fill(sent);
    await readable(app.page, "the page where the first round is opened");
    await press("Open the round");
    await says(/^Round 1 is open\./);
    await point("Point 1.1 of reviewer-1").waitFor(LONG);
    await says("1 point: 0 answered, 0 refused by the checks, 1 not answered.");
    assert.equal(readFileSync(join(revision, "round-1", "submitted", "main.md"), "utf8"), TEXT);
    assert.equal(readFileSync(manuscript, "utf8"), REVISED);
    assert.equal(readFileSync(join(sent, "manuscript", "main.md"), "utf8"), TEXT);
  });

  test(
    "a point is answered on the page, and what is not saved is kept until it is",
    LONG,
    async () => {
      const first = point("Point 1.1 of reviewer-1");
      const kept = join(ownFolder(settings), "answers");
      const copies = () => (existsSync(kept) ? readdirSync(kept).length : 0);
      const others = copies();
      await first.getByRole("button", { name: "Change the comment" }).click();
      await first.getByLabel("The comment").fill("How old were they? 何歳?");
      await first.getByLabel("The answer").fill("-- They were adults.\n\nWe say so now.");
      await expectSoon(() => copies() === others + 1, "what was typed is kept");
      assert.doesNotMatch(readFileSync(note, "utf8"), /何歳/);
      await readable(app.page, "the page where a point is answered");
      await first.getByRole("button", { name: "Save this point" }).click();
      await says("This point is saved in the file of the round.");
      // The answer names no change, and no reason for none.
      await says("1 point: 0 answered, 1 refused by the checks, 0 not answered.");
      const saved = readFileSync(note, "utf8");
      for (const words of ["How old were they? 何歳?", "-- They were adults.", "We say so now."])
        assert.ok(saved.includes(words), words);
      await expectSoon(() => copies() === others, "the copy goes once it is saved");
    },
  );

  test(
    "one that is dropped while a backup has it goes once it can, though another is still typed",
    LONG,
    async () => {
      const first = point("Point 1.1 of reviewer-1");
      const kept = join(ownFolder(settings), "answers");
      const copies = () => (existsSync(kept) ? readdirSync(kept) : []);
      const has = (words: string) => copies().some((one) => read(one)?.includes(words));
      const read = (one: string) => {
        try {
          return readFileSync(join(kept, one), "utf8");
        } catch {
          // The app has just taken it away, or another program has it.
          return null;
        }
      };
      await expectSoon(() => copies().length === 0, "nothing is kept before");
      await press("Add a point");
      const reviewer = app.page.getByLabel("The reviewer", { exact: true });
      const adding = app.page.locator("form").filter({ has: reviewer });
      await adding.getByLabel("The comment").fill("And the children? 子供は?");
      await first.getByLabel("The answer").fill("This is to be dropped.");
      await expectSoon(() => has("And the children?") && has("dropped."), "both are kept");
      const [held = ""] = copies();
      const letGo = await holding(join(kept, held));
      try {
        await first.getByRole("button", { name: "Drop what I typed" }).click();
        await press("Yes, drop it");
        await says(
          /^Words you typed for a point, and saved or dropped since, could not be removed/,
        );
        await readable(app.page, "an answer that could not be removed");
        assert.equal(copies().length, 2);
      } finally {
        await letGo();
      }
      // Nobody does anything.
      await expectSoon(() => !copies().includes(held), "the one with the dropped answer is gone");
      assert.ok(has("And the children?") && !has("dropped."));
      const said = app.page.getByText(/could not be removed/);
      await said.waitFor({ ...LONG, state: "detached" });
      await adding.getByRole("button", { name: "Drop what I typed" }).click();
      await press("Yes, drop it");
      await expectSoon(() => copies().length === 0, "nothing is kept any more");
      await press("Add a point");
    },
  );

  test("the page follows what is written in the round's file", LONG, async () => {
    const [head] = readFileSync(note, "utf8").split("reviewers:\n");
    const said = '{kind: text, quote: "We counted each case twice.", section: Results}';
    const not = '{kind: text, quote: "A case was any adult.", section: Methods}';
    const more = MORE.map((comment, at) => `  - {id: "2.${at + 1}", comment: "${comment}"}`);
    writeFileSync(
      note,
      `${head}reviewers:
- id: reviewer-1
  points:
  - {id: "1.1", comment: "Say how the cases were counted. 数え方は?", response: "We now say it.", changed: [${said}]}
  - {id: "1.2", comment: Define a case., response: We have defined it., changed: [${not}]}
- id: reviewer-2
  points:
${more.join("\n")}
`,
    );
    await says("32 points: 1 answered, 1 refused by the checks, 30 not answered.");
    // The point that was on the page has another comment and an answer, and is still the same point.
    const first = point("Point 1.1 of reviewer-1");
    await first.getByText("Answered", { exact: true }).waitFor(LONG);
    assert.equal(await first.getByLabel("The answer").inputValue(), "We now say it.");
    await press("Next point");
    const second = point("Point 1.2 of reviewer-1");
    await second.getByText(/the manuscript does not now read it/).waitFor();
    assert.equal(await second.getByText("A case was any adult.").count(), 1);
  });

  const SIZES = [
    { width: 1100, height: 780 },
    // Here the list is over the point, and not beside it.
    { width: 640, height: 480 },
  ];
  for (const size of SIZES) {
    const { width, height } = size;
    const name = `in a long list the point the person is at and its name are in sight, at ${width}`;
    test(name, LONG, async () => {
      await app.page.setViewportSize(size);
      await press(/^2\.27 /);
      for (const id of ["2.27", "2.28", "2.29", "2.30"]) {
        await point(`Point ${id} of reviewer-2`).waitFor();
        const title = app.page.getByRole("heading", { name: `Point ${id} of` });
        await inSight(title, height, `the name of ${id}`);
        await inSight(app.page.getByRole("button", { name: new RegExp(`^${id} `) }), height, id);
        if (id !== "2.30") await press("Next point");
      }
    });
  }

  test("it can be read and used in a small window and a large one", LONG, async () => {
    for (const [width, height] of [
      [1100, 780],
      [1600, 900],
      [640, 700],
    ] as const) {
      await app.page.setViewportSize({ width, height });
      const what = `the page ${width} pixels wide`;
      await readable(app.page, what);
      await fits(app.page, width, what);
    }
  });

  test("two quick presses open one round, and the page goes to it", LONG, async () => {
    await app.page.setViewportSize({ width: 1100, height: 780 });
    await press("Open another round");
    await app.page.getByText(/^Yes, neither has changed since/).click();
    await readable(app.page, "the page where another round is opened");
    await app.page.getByRole("button", { name: "Open the round" }).dblclick(LONG);
    await says(/^Round 2 is open\./);
    await app.page.getByRole("heading", { name: "Round 2", exact: true }).waitFor(LONG);
    await point("Point 1.1 of reviewer-1").waitFor(LONG);
    assert.deepEqual(readdirSync(revision).sort(), [
      "round-1",
      "round-1.yaml",
      "round-2",
      "round-2.yaml",
    ]);
    assert.equal(readFileSync(join(revision, "round-2", "submitted", "main.md"), "utf8"), REVISED);
    // The first is still there, with its answers.
    await app.page.getByRole("radio", { name: "Round 1" }).click();
    await says("32 points: 1 answered, 1 refused by the checks, 30 not answered.");
  });

  test(
    "a point leads to the text, and is answered once its change is saved there",
    LONG,
    async () => {
      const beside = app.page.getByRole("region", { name: "The point you came from" });
      const text = app.page.getByRole("textbox", { name: "The text of manuscript/main.md" });
      const selected = () =>
        text.evaluate((element) =>
          (element.getRootNode() as unknown as Document).getSelection()?.toString(),
        );
      await press(/^1\.2 /);
      await press("Go to the text");
      await beside.getByText("Refused by the checks", { exact: true }).waitFor(LONG);
      await text.waitFor(LONG);
      await press("Show these words in the text");
      await beside.getByText(/^These words were not found in this file/).waitFor();
      for (const [width, height] of [
        [1600, 900],
        [640, 480],
        [1100, 780],
      ] as const) {
        await app.page.setViewportSize({ width, height });
        const what = `the text with a point beside it, ${width} pixels wide`;
        await readable(app.page, what);
        await fits(app.page, width, what);
      }
      // The answer says that a case was any adult, and the text says "an".
      await text.click();
      for (const key of ["Control+Home", "ArrowDown", "ArrowDown", "End"]) {
        await app.page.keyboard.press(key);
      }
      for (const _ of " adult.") await app.page.keyboard.press("ArrowLeft");
      await app.page.keyboard.insertText("y");
      await beside.getByText(/^The checks read the text as it is saved\./).waitFor();
      await app.page.getByRole("button", { name: "Save", exact: true }).click();
      await beside.getByText("Answered", { exact: true }).waitFor(LONG);
      assert.equal(readFileSync(manuscript, "utf8"), REVISED.replace("an adult", "any adult"));
      await press("Show these words in the text");
      assert.equal(await selected(), "A case was any adult.");
      await press("Back to point 1.2");
      await point("Point 1.2 of reviewer-1").waitFor();
      await app.page.locator("h3:focus", { hasText: "Point 1.2 of reviewer-1" }).waitFor();
      await says("32 points: 2 answered, 0 refused by the checks, 30 not answered.");
    },
  );

  test("the words selected in the text are what an answer says was changed", LONG, async () => {
    const beside = app.page.getByRole("region", { name: "The point you came from" });
    const its = () => readFileSync(join(revision, "round-2.yaml"), "utf8");
    await app.page.getByRole("radio", { name: "Round 2" }).click();
    await point("Point 1.1 of reviewer-1").waitFor(LONG);
    await press("Go to the text");
    await app.page.getByRole("textbox", { name: "The text of manuscript/main.md" }).click(LONG);
    for (const key of ["Control+Home", "ArrowDown", "ArrowDown", "End", "Shift+Home"]) {
      await app.page.keyboard.press(key);
    }
    await readable(app.page, "the text with a point it can be claimed for");
    await press("This answers point 1.1");
    await beside.getByText(/^The answer now says that the text reads this\./).waitFor(LONG);
    assert.match(its(), /quote: A case was any adult\./);
    await beside.getByRole("button", { name: "Take this out of the answer" }).click();
    await beside.getByText(/^The answer no longer says that this was changed\./).waitFor(LONG);
    assert.doesNotMatch(its(), /any adult/);
    await press("Back to point 1.1");
    await point("Point 1.1 of reviewer-1").waitFor();
  });

  test("the page says which points are not ready, and leads to each", LONG, async () => {
    const end = app.page.getByRole("region", { name: /^The response letter/ });
    await end
      .getByRole("button", { name: /^Point 1\.1 of reviewer-1, round 2: Not answered/ })
      .click();
    await app.page.locator("h3:focus", { hasText: "Point 1.1 of reviewer-1" }).waitFor();
    await app.page.getByRole("heading", { name: "Round 2", exact: true }).waitFor();
    assert.equal(await end.getByRole("button", { name: /^Point / }).count(), 31);
  });

  test(
    "once every point is answered the letter and the marked copy are made, and stand there to be opened",
    LONGER,
    async () => {
      const end = app.page.getByRole("region", { name: /^The response letter/ });
      const said = '{kind: text, quote: "We counted each case twice.", section: Results}';
      const answer = `response: "We now say it.", changed: [${said}]`;
      for (const [number, comments] of [
        [1, MORE.slice(0, 2)],
        [2, ["And the ages?"]],
      ] as const) {
        const path = join(revision, `round-${number}.yaml`);
        const [head] = readFileSync(path, "utf8").split("reviewers:\n");
        // The second round was opened of the text as it now is, so nothing in it is new.
        const how = number === 1 ? answer : 'response: "We did not.", rebutted: "We have no ages."';
        const points = comments.map(
          (one, at) => `  - {id: "1.${at + 1}", comment: "${one}", ${how}}`,
        );
        writeFileSync(
          path,
          `${head}reviewers:\n- id: reviewer-1\n  points:\n${points.join("\n")}\n`,
        );
      }
      const both = end.getByRole("button", { name: "Make the letter and the copy" });
      await both.waitFor(LONG);
      const was = join(settings, "as sent 前.docx");
      if (APP_HAS_PANDOC) makeWordFile(was, TEXT);
      await end.getByLabel(/^The Word file that the journal received/).fill(was);
      await both.click();
      const letter = join(folder, "build", "response-to-reviewers.docx");
      if (APP_HAS_PANDOC) {
        await end.getByText(/^The response letter is made\./).waitFor(LONG);
        await end.getByRole("button", { name: "Open response-to-reviewers.docx" }).waitFor(LONG);
        await end.getByRole("button", { name: "Open marked-up\\manuscript.docx" }).waitFor(LONG);
        assert.ok(existsSync(letter));
        assert.ok(existsSync(join(folder, "build", "marked-up", "manuscript.docx")));
      } else {
        await end
          .getByText(/^There is no letter from this, so no copy was made either\./)
          .waitFor(LONG);
        assert.ok(!existsSync(letter));
      }
      for (const [width, height] of [
        [1600, 900],
        [640, 700],
        [1100, 780],
      ] as const) {
        await app.page.setViewportSize({ width, height });
        const what = `the end of the page, ${width} pixels wide`;
        await readable(app.page, what);
        await fits(app.page, width, what);
      }
    },
  );

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
