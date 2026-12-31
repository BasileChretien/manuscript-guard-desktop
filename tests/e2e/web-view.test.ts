// The part of Windows that draws the app's window: what the app has it send to Microsoft, and not.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
    const folder = /--user-data-dir="?([^"]+?)"?(?: --|$)/.exec(app.webView())?.[1];
    assert.ok(folder, app.webView());
    // The crash reporter's own settings: "sdPC", a version, and its options, the first of which is
    // that it sends what it has.
    const file = join(folder, "Crashpad", "settings.dat");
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
