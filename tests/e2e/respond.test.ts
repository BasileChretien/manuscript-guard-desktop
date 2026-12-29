// The page where the reviewers are answered, in the built app: a round that is opened is on it, and it
// follows what somebody writes in the round's file.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { Locator } from "playwright-core";
import { RunningApp } from "../support/app.ts";
import { readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const TEXT = "# Methods\n\nA case was an adult.\n\n# Results\n\nWe counted.\n";
/** Enough of them that the list is longer than the window. */
const MORE = Array.from(
  { length: 30 },
  (_, at) => `Say more of table ${at + 1}, and why it is there.`,
);

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const manuscript = join(folder, "manuscript", "main.md");
const note = join(folder, "revision", "round-1.yaml");

describe("the page where the reviewers are answered", () => {
  let app: RunningApp;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click();
  const says = (what: string | RegExp) => app.page.getByText(what).first().waitFor(LONG);
  const point = (name: string) => app.page.getByRole("region", { name, exact: true });

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    writeFileSync(
      join(folder, "paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: drafting\n",
    );
    mkdirSync(join(folder, "manuscript"));
    writeFileSync(manuscript, TEXT);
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
    for (const one of [settings, folder]) rmSync(one, { recursive: true, force: true });
  });

  test("a round that is opened with its tool is then on the page", LONG, async () => {
    await says(/^There is no round of review in this project yet/);
    await press("Open a round with the tool respond");
    await press("Run");
    await says("It finished without an error.");
    await press("Your project");
    await app.page.getByRole("button", { name: "Answer the reviewers" }).click(LONG);
    await point("Point 1.1 of reviewer-1").waitFor(LONG);
    await says("1 point: 0 answered, 0 refused by the checks, 1 not answered.");
  });

  test("the page follows what is written in the round's file", LONG, async () => {
    writeFileSync(manuscript, TEXT.replace("We counted.", "We counted each case twice."));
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
    await point("Point 1.1 of reviewer-1").getByText("We now say it.").waitFor();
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
      const inSight = async (what: Locator, says: string) => {
        const box = await what.boundingBox();
        const isIn = box !== null && box.y > -1 && box.y + box.height < height + 1;
        assert.ok(isIn, `${says}: ${JSON.stringify(box)}`);
      };
      for (const id of ["2.27", "2.28", "2.29", "2.30"]) {
        await point(`Point ${id} of reviewer-2`).waitFor();
        const title = app.page.getByRole("heading", { name: `Point ${id} of` });
        await inSight(title, `the name of ${id}`);
        await inSight(app.page.getByRole("button", { name: new RegExp(`^${id} `) }), id);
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
      await readable(app.page, `the page ${width} pixels wide`);
      const wide = await app.page.evaluate(() => document.documentElement.scrollWidth);
      assert.ok(wide <= width, `${wide} at ${width}`);
    }
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
