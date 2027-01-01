// The part of Windows that draws the app's window: what the app has it send to Microsoft, and not.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, before, describe, test } from "node:test";
import { RunningApp, until } from "../support/app.ts";

const LONG = { timeout: 120_000 };

/** What the app remembers goes here, and not among what the app of whoever runs the tests does. */
const settings = mkdtempSync(join(tmpdir(), "manuscript-guard-settings-"));
process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
after(() => rmSync(settings, { recursive: true, force: true }));

describe("the web view that draws the window", () => {
  let app: RunningApp;
  before(async () => {
    app = await RunningApp.start();
  }, LONG);
  after(() => app?.crash());

  // A report of a crash has a part of what was in memory, with the person's name in Windows for one.
  test("sends Microsoft no report of a crash", LONG, async () => {
    // The crash reporter's own settings: "sdPC", a version, and its options, the first of which is
    // that it sends what it has.
    const file = join(app.webViewFolder(), "Crashpad", "settings.dat");
    const kept = await until("the crash reporter has its settings", () =>
      existsSync(file) ? readFileSync(file) : undefined,
    );
    assert.equal(kept.subarray(0, 4).toString("latin1"), "sdPC");
    assert.equal(kept.readUInt32LE(8) & 1, 0, "the crash reporter sends its reports");
  });

  test("looks up no address with SmartScreen", LONG, () => {
    assert.match(app.webView(), /--disable-features=\S*\bmsSmartScreenProtection\b/);
  });
});

// A browser keeps what is typed in a form, to offer it again. Here that can be the name of a paper that
// somebody else wrote. `app.test.ts` has that none is kept.
test("what an earlier version of the app kept of what was typed is removed", LONG, async (t) => {
  const own = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-"));
  const before = await RunningApp.start(own);
  const file = join(before.webViewFolder(), "Default", "Web Data");
  await before.close();
  const kept = () => readFileSync(file).includes("Zylquorbane");
  const forms = new DatabaseSync(file, { timeout: 10_000 });
  // Of today: the web view itself drops those that are not used for a year.
  const now = Math.floor(Date.now() / 1000);
  forms
    .prepare(
      "INSERT INTO autofill (name, value, value_lower, date_created, date_last_used, count) VALUES (?, ?, ?, ?, ?, 1)",
    )
    .run("paper", "Zylquorbane.docx", "zylquorbane.docx", now, now);
  forms.close();
  assert.ok(kept());
  const app = await RunningApp.start(own);
  // One that stays open after a failure would keep the whole run from ending.
  t.after(() => app.crash());
  await until("it is gone", () => !kept() || undefined);
  await app.close();
  assert.ok(!kept());
  rmSync(own, { recursive: true, force: true });
});
