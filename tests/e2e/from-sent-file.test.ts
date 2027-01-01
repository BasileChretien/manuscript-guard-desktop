// A round opened from the file that the journal received, in the built app, and an author's word for words
// that the engine cannot be sure are new.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { readable } from "../support/readable.ts";

const LONG = { timeout: 180_000 };
const LONGER = { timeout: 420_000 };
const BODY = "\\section{Results}\nWe counted each case twice.\n";
const SENT = `\\documentclass{article}\n\\begin{document}\n${BODY}\\end{document}\n`;
/** The text has changed since it was sent, before the round was opened. */
const NOW = "# Results\n\nWe counted each case, twice.\n";
const NEAREST = "We counted each case twice.";
const BY = "Björn Beispiel";
/** The round's file, once a point claims words that differ from what was sent in a sign alone. */
const CLAIMED = `reviewers:
- id: reviewer-1
  points:
  - id: '1.1'
    comment: How did you count?
    response: Twice, and the text says so now.
    changed:
    - kind: text
      quote: We counted each case, twice.
      section: Results
`;

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
const elsewhere = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-sent-送-"));
const file = join(elsewhere, "as sent 前.tex");
const note = join(folder, "revision", "round-1.yaml");

describe("the file that was sent, and an author's word", () => {
  let app: RunningApp;
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click(LONG);
  const says = (what: string | RegExp) => app.page.getByText(what).first().waitFor(LONG);

  before(async () => {
    process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
    writeFileSync(
      join(folder, "paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: design\n",
    );
    writeFileSync(
      join(folder, "authors.yaml"),
      `schema: manuscript-guard/authors/1
authors:
  - {given: Ana, family: Exemple, email: ana@example.org}
  - {given: Björn, family: Beispiel}
`,
    );
    mkdirSync(join(folder, "manuscript"));
    writeFileSync(join(folder, "manuscript", "main.md"), NOW);
    writeFileSync(file, SENT);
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
  }, LONG);
  after(async () => {
    await app?.crash();
    if (kept === undefined) delete process.env.MANUSCRIPT_GUARD_SETTINGS;
    else process.env.MANUSCRIPT_GUARD_SETTINGS = kept;
    for (const one of [settings, folder, elsewhere]) rmSync(one, { recursive: true, force: true });
  });

  test("a round is opened from the file that the journal received", LONG, async () => {
    await says(/^There is no round of review in this project yet/);
    await app.page.getByText(/I have the file that the journal received$/).click();
    await app.page.getByRole("textbox", { name: "The file that the journal received" }).fill(file);
    await readable(app.page, "the page where the file that was sent is named");
    await press("Open the round");
    await says(/^Round 1 is open\./);
    await says("as sent 前.tex");
    // The round keeps its text, as it is printed.
    const text = join(folder, "revision", "round-1", "submitted", "printed.md");
    assert.match(readFileSync(text, "utf8"), /^We counted each case twice\.$/m);
    assert.equal(readFileSync(file, "utf8"), SENT);
  });

  test(
    "an author says that the words are new, and the answer rests on their word",
    LONGER,
    async () => {
      // As a co-author writes it, or the engine from the words that are selected in the text.
      const now = readFileSync(note, "utf8");
      const at = now.search(/^reviewers:/m);
      assert.ok(at > 0, now);
      writeFileSync(note, now.slice(0, at) + CLAIMED);
      const first = app.page.getByRole("region", { name: "Point 1.1 of reviewer-1", exact: true });
      await first.getByText(NEAREST, { exact: true }).waitFor(LONG);
      await first.getByRole("button", { name: "An author says that these words are new" }).click();
      await first.getByRole("button", { name: /Who says so/ }).click(LONG);
      await app.page.getByRole("option", { name: BY }).click();
      await readable(app.page, "the page where an author gives their word");
      await first.getByRole("button", { name: "Go on" }).click();
      const asks = app.page.getByRole("alertdialog", { name: `Say this in the name of ${BY}?` });
      await asks.getByText(NEAREST, { exact: true }).waitFor();
      await readable(app.page, "the question before an author's word is kept");
      await asks.getByRole("button", { name: "Yes, I say so" }).click();
      await first.getByText(new RegExp(`^${BY}, \\d{4}-\\d\\d-\\d\\d$`)).waitFor(LONG);
      await says("1 point: 1 answered, 0 refused by the checks, 0 not answered.");
      const [word] = readdirSync(join(folder, "approvals"), { recursive: true }).map(String);
      assert.ok(word, "the word is kept with the other sign-offs");
    },
  );

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
