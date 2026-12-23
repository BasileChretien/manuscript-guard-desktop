// The app as a person starts it: its window, its shell and the pinned engine together.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import axe from "axe-core";
import map from "../../engine/app-map.json" with { type: "json" };
import { alive, RunningApp, until } from "../support/app.ts";

const LONG = { timeout: 120_000 };

describe("the app", () => {
  let app: RunningApp;
  const heading = (name: RegExp) => app.page.getByRole("heading", { level: 1, name });

  /** What the window's console says is wrong, on every screen the tests below go through. What the
   * content policy refuses is said there too. */
  const faults: string[] = [];

  before(async () => {
    app = await RunningApp.start();
    app.page.on("console", (one) => {
      if (one.type() === "error") faults.push(one.text());
    });
    app.page.on("pageerror", (error) => faults.push(String(error)));
  }, LONG);
  after(() => app?.crash());

  test("starts its engine and says which it is", LONG, async () => {
    await heading(/ready/i).waitFor(LONG);
    const said = await app.page.getByRole("main").innerText();
    assert.match(said, new RegExp(`manuscript-guard ${map.engine.replaceAll(".", "\\.")}`));
    assert.match(said, new RegExp(`${map.commands.length} commands`));
  });

  test("a page loaded again has one engine", LONG, async () => {
    const first = app.engine();
    assert.notEqual(first.length, 0);
    await app.page.reload();
    await heading(/ready/i).waitFor(LONG);
    assert.deepEqual(alive(first), []);
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`can be read by everyone, in ${colorScheme}`, LONG, async () => {
      await app.page.emulateMedia({ colorScheme });
      await app.page.evaluate(axe.source);
      const found = await app.page.evaluate("axe.run()");
      assert.deepEqual((found as axe.AxeResults).violations, []);
    });
  }

  test("the window can ask the shell for nothing but its engine", LONG, async () => {
    for (const command of ["plugin:window|close", "plugin:app|version", "plugin:event|emit"]) {
      const answer = await app.page.evaluate(
        `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}).then(() => "done", String)`,
      );
      assert.match(String(answer), /not allowed/, command);
    }
  });

  test("an engine that dies is said, and one press starts another", LONG, async () => {
    for (const id of app.engine()) process.kill(id);
    await heading(/stopped/i).waitFor(LONG);
    await app.page.getByRole("button", { name: /start the engine again/i }).click();
    await heading(/ready/i).waitFor(LONG);
  });

  test("no screen broke a rule of the window, and one that does is noticed", LONG, async () => {
    assert.deepEqual(faults, []);
    // A style that is neither in the app's files nor the one React Aria adds.
    await app.page.evaluate("document.head.append(document.createElement('style'))");
    await app.page.evaluate("document.head.lastChild.textContent = 'p { color: red }'");
    await until("the refusal is said", () => faults.find((one) => /style-src/.test(one)));
  });

  test("closed, it leaves no engine behind", LONG, async () => {
    const engine = app.engine();
    assert.notEqual(engine.length, 0);
    await app.close();
    assert.deepEqual(alive(engine), []);
  });
});

test("an app that crashes leaves no engine behind", LONG, async () => {
  const app = await RunningApp.start();
  const engine = await until("the engine runs", () => {
    const running = app.engine();
    return running.length > 0 ? running : undefined;
  });
  await app.crash();
  await until("the engine has ended", () => (alive(engine).length === 0 ? true : undefined));
});
