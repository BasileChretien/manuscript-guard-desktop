// The publisher's proof in the built app: a file is named and compared with what was sent, what to ask for
// is listed with what was not compared, and everyone can read it.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { RunningApp } from "../support/app.ts";
import { APP_HAS_PANDOC } from "../support/pandoc.ts";
import { fits, readable } from "../support/readable.ts";
import { sentPaper } from "../support/sent-paper.ts";

const LONG = { timeout: 180_000 };
/** Several of the engine's commands one after the other. Each wait ends before, and so says which. */
const LONGER = { timeout: 420_000 };

const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
/** Its name is long and has no place to break, as many a person's has. */
const folder = mkdtempSync(join(tmpdir(), "manuscript_guard_a_paper_that_has_a_long_name_論文-"));
const away = mkdtempSync(join(tmpdir(), "manuscript_guard_what_a_publisher_sent_校正-"));

describe("the page where the publisher's proof is compared", () => {
  let app: RunningApp;
  let files: Awaited<ReturnType<typeof sentPaper>>;
  /** What the window's console says is wrong, which is where the content policy says what it refused. */
  const faults: string[] = [];
  const kept = process.env.MANUSCRIPT_GUARD_SETTINGS;

  const line = () => app.page.getByRole("region", { name: "The proof", exact: true });
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).click();
  const says = (what: string | RegExp) => line().getByText(what).first().waitFor(LONG);
  const field = (name: string) => line().getByRole("textbox", { name });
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
    files = await sentPaper(folder, away);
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
    for (const one of [settings, folder, away]) rmSync(one, { recursive: true, force: true });
  });

  test(
    "a proof is compared with the file that was sent, and what is wrong in it is listed",
    LONGER,
    async () => {
      await says(/When the publisher sends the paper set in type/);
      await field("The publisher’s proof").fill(files.wrong);
      // Nothing was sent from this project.
      await press("Compare the proof");
      await says(/^If you sent a Word file that is not in the pack/);
      // A switch is drawn beside its box, and is pressed as a person does.
      await line()
        .getByText("Compare it with another file than the one in the pack", { exact: true })
        .click();
      await field("The document that was sent").fill(files.sent);
      await press("Compare the proof");
      const asks = line().getByRole("list", { name: "To ask of the production office" });
      await asks.waitFor(LONG);
      const said = (await asks.getByRole("listitem").allTextContents()).join("\n");
      assert.match(said, /replace "64\.3" with "63\.4"/);
      assert.match(said, /restore "Ada Example"/);
      await line().getByRole("list", { name: "What was not compared" }).waitFor(LONG);
      for (const one of await line().locator("summary").all()) await one.click();
      await looksRight("the page with what is wrong in a proof");
    },
  );

  test(
    "one with nothing wrong is said to be that, beside what was not compared",
    LONG,
    async () => {
      await field("The publisher’s proof").fill(files.clean);
      await press("Compare the proof");
      await says(/The comparison found nothing to ask for\. It does not read everything/);
      await line().getByRole("list", { name: "What was not compared" }).waitFor(LONG);
      assert.equal(
        await line().getByRole("list", { name: "To ask of the production office" }).count(),
        0,
      );
    },
  );

  test("one that is compared with the pack says so once the pack is made again", {
    ...LONGER,
    skip: !APP_HAS_PANDOC,
  }, async () => {
    const pack = app.page.getByRole("region", { name: "The pack", exact: true });
    const old = line().getByText(/^The project or its pack has changed since this was compared/);
    await press("Make the pack");
    await pack.getByText(/^The pack is made\. Read what is in it/).waitFor(LONG);
    await line()
      .getByText("Compare it with another file than the one in the pack", { exact: true })
      .click();
    await press("Compare the proof");
    await says(/build.submission/);
    await line().getByRole("list", { name: "What was not compared" }).waitFor(LONG);
    assert.equal(await old.count(), 0);
    // The folder says nothing of what is built in it.
    await press("Make the pack");
    await old.waitFor(LONG);
  });

  test("the content policy refused nothing", () => {
    assert.deepEqual(faults, []);
  });
});
