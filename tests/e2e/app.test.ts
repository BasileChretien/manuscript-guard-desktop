// The app as a person starts it: its window, its shell and the pinned engine together.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import axe from "axe-core";
import map from "../../engine/app-map.json" with { type: "json" };
import { alive, RunningApp, until } from "../support/app.ts";
import { Lab, VARIABLE } from "../support/lab.ts";

const LONG = { timeout: 120_000 };

describe("the app", () => {
  let app: RunningApp;
  const heading = (name: RegExp) => app.page.getByRole("heading", { level: 1, name });
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).first().click();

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

  /** Whether everyone can read and use what the window shows now, in light and in dark. */
  async function readable(what: string) {
    await app.page.evaluate(axe.source);
    for (const colorScheme of ["light", "dark"] as const) {
      await app.page.emulateMedia({ colorScheme });
      const found = (await app.page.evaluate("axe.run()")) as axe.AxeResults;
      const said = found.violations.map((one) => [one.id, one.nodes.map((node) => node.html)]);
      assert.deepEqual(said, [], `${what}, in ${colorScheme}`);
    }
  }

  test("can be read by everyone", LONG, () => readable("the first screen"));

  test("a tool is found, asked about and run, and says how it went", LONG, async () => {
    await press("All tools");
    await heading(/all tools/i).waitFor();
    // Hidden while it is empty, what it says later could go unsaid by a screen reader.
    const shown = "getComputedStyle(document.querySelector('[role=status]')).display";
    assert.notEqual(await app.page.evaluate(shown), "none");
    await readable("the list of tools");
    await press(/^audit /);
    await heading(/^audit$/).waitFor();
    await press("Run");
    await app.page.getByRole("alert").waitFor();
    await readable("the longest form, with something missing");
    await press("Back to all tools");
    await app.page.getByRole("searchbox").fill("each stage means");
    await press(/^stages /);
    await app.page.getByLabel(/^Folder to work in/).fill(tmpdir());
    await press("Run");
    await app.page.getByRole("alertdialog").waitFor();
    await readable("the question");
    await press("Run it");
    await app.page.getByText("It finished without an error.").waitFor(LONG);
    assert.equal(await app.page.evaluate("document.activeElement.textContent"), "Run");
    assert.match(
      await app.page.getByRole("main").innerText(),
      /manuscript-guard stages[\s\S]*submission/,
    );
    await readable("a run that has ended");
  });

  test("a paper is audited, and what was found is shown to everyone", LONG, async () => {
    const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    writeFileSync(join(folder, "paper.md"), "# Results\n\nOf 120 patients, 45 improved.\n");
    writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
    await press("All tools");
    await app.page.getByRole("searchbox").fill("");
    await press(/^audit /);
    await app.page.getByLabel(/^Folder to work in/).fill(folder);
    await app.page.getByLabel(/^paper/).fill("paper.md");
    await app.page.getByLabel(/^--against/).fill("results.csv");
    await app.page.getByText("--json", { exact: true }).click();
    await press("Run");
    await press("Run it");
    const found = app.page.getByRole("list", { name: "What it found" });
    await found.waitFor(LONG);
    assert.match(
      await found.innerText(),
      /^Fix now\s+Numbers in the outputs\s+45 is in no output given\s+paper\.md \(line 3\)/,
    );
    await readable("what was found");
    rmSync(folder, { recursive: true, force: true });
  });

  /** The folders that audits have among the computer's temporary files. */
  const auditFolders = () =>
    readdirSync(tmpdir()).filter((one) => one.startsWith("manuscript-guard-audit-"));
  /** That of the audit below. */
  let kept: string | undefined;

  test("a paper is audited from its own screen, and its report is saved", LONG, async () => {
    const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    writeFileSync(join(folder, "paper.md"), "# Results\n\nOf 120 patients, 45 improved.\n");
    writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
    await press("Audit a paper");
    await heading(/^Audit a paper$/).waitFor();
    await readable("the form of an audit");
    // As Windows copies a path.
    await app.page.getByLabel(/^The paper/).fill(`"${join(folder, "paper.md")}"`);
    await app.page.getByLabel(/^The results of the analysis/).fill(join(folder, "results.csv"));
    await app.page.getByText("Look the references up on the internet", { exact: true }).click();
    await press("Audit the paper");
    await app.page.getByRole("alertdialog").waitFor();
    await readable("the question before a lookup");
    await press("Not now");
    await app.page.getByText("Look the references up on the internet", { exact: true }).click();
    const before = auditFolders();
    await press("Audit the paper");
    const found = app.page.getByRole("list", { name: "What it found" });
    await found.waitFor(LONG);
    assert.match(await found.innerText(), /45 is in no output given/);
    kept = auditFolders().find((one) => !before.includes(one));
    assert.notEqual(kept, undefined);

    await press("Save the report as a PDF");
    const report = join(folder, "報告.pdf");
    const script = join(import.meta.dirname, "../support/save-as.ps1");
    const shell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
    const proposed = execFileSync("powershell.exe", [...shell, "-Path", report], {
      encoding: "utf8",
    });
    await app.page.getByText("It is saved.").waitFor();
    const documents = join(homedir(), "Documents");
    const there = existsSync(documents) ? readdirSync(documents) : [];
    assert.ok(
      existsSync(report),
      `Saved, and not as ${report}. The window proposed ${proposed.trim()}. In Documents: ${there.filter((one) => one.endsWith(".pdf") && one.includes("audit"))}`,
    );
    assert.equal(readFileSync(report).subarray(0, 5).toString(), "%PDF-");
    await readable("an audit that has ended");
    rmSync(folder, { recursive: true, force: true });
  });

  test(
    "Settings has the providers the engine knows, and what each says of a text",
    LONG,
    async () => {
      await app.page.getByRole("button", { name: "Settings" }).click();
      const mistral = app.page.getByRole("region", { name: "Mistral" });
      await mistral.waitFor(LONG);
      // Whether this computer has a key for it, or Ollama, is the computer's own affair.
      await mistral
        .getByRole("button", { name: /a key|the key/i })
        .first()
        .waitFor();
      await app.page
        .getByText(/^Ollama .*this computer/)
        .first()
        .waitFor(LONG);
      await mistral.getByText("What Mistral says it does with your text").click();
      await readable("Settings");
      await mistral
        .getByRole("button", { name: /a key|replace the key/i })
        .first()
        .click();
      await readable("the field of a key");
      await app.page.getByRole("button", { name: "Cancel" }).click();
      await app.page.getByRole("button", { name: "Audit a paper" }).click();
    },
  );

  test("a paper is sent to its panel on a yes, with the key its author typed", LONG, async () => {
    const lab = await Lab.open();
    const listed = `manuscript-guard ${VARIABLE} ${lab.address}`;
    try {
      await press("Review panel");
      await app.page.getByLabel(/^Folder of the paper/).fill(lab.folder);
      await press("See what would be sent");
      const to = app.page.getByRole("region", { name: "lab" });
      await to.waitFor(LONG);
      await readable("what would be sent");
      await press("Add a key for lab");
      await app.page.getByLabel("Your key for lab").fill("invented-key-of-nobody");
      await press("Keep this key");
      await to.getByText("Windows keeps your key.").waitFor(LONG);
      assert.equal(lab.calls.length, 0);
      await press("Send it to be read");
      await app.page.getByRole("alertdialog").waitFor();
      await readable("the question before a paper is sent");
      await press("Not now");
      assert.equal(lab.calls.length, 0);
      await press("Send it to be read");
      await app.page.getByRole("button", { name: "Send it", exact: true }).click();
      await app.page.getByText(/^It has finished\./).waitFor(LONG);
      const keys = new Set(lab.calls.map((call) => call.key));
      assert.deepEqual([...keys], ["Bearer invented-key-of-nobody"]);
      assert.doesNotMatch(await app.page.content(), /invented-key/);
      await readable("a panel that has read");
      await press("Audit a paper");
    } finally {
      // The key is of this test alone, and does not stay in Windows.
      execFileSync("cmdkey.exe", [`/delete:${listed}`]);
      lab.close();
    }
  });

  test("the window can ask the shell for nothing but what the app does", LONG, async () => {
    for (const command of [
      "plugin:window|close",
      "plugin:app|version",
      "plugin:event|emit",
      "plugin:dialog|message",
      "plugin:opener|open_path",
      "plugin:opener|reveal_item_in_dir",
    ]) {
      const answer = await app.page.evaluate(
        `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}).then(() => "done", String)`,
      );
      assert.match(String(answer), /not allowed/, command);
    }
    // A page of another site, and one of a provider's that asks the person for a key.
    for (const url of ["https://example.org/", "https://openrouter.ai/auth?callback_url=x"]) {
      const other = await app.page.evaluate(
        `window.__TAURI_INTERNALS__.invoke("plugin:opener|open_url", { url: "${url}" })
            .then(() => "done", String)`,
      );
      assert.match(String(other), /not allowed/i, url);
    }
  });

  test("an engine that dies is said, and one press starts another", LONG, async () => {
    for (const id of app.engine()) process.kill(id);
    await heading(/stopped/i).waitFor(LONG);
    await app.page.getByRole("button", { name: /start the engine again/i }).click();
    // The person comes back to the page they were on.
    await heading(/^Audit a paper$/).waitFor(LONG);
  });

  test("no screen broke a rule of the window, and one that does is noticed", LONG, async () => {
    assert.deepEqual(faults, []);
    // A style that is neither in the app's files nor the one React Aria adds.
    await app.page.evaluate("document.head.append(document.createElement('style'))");
    await app.page.evaluate("document.head.lastChild.textContent = 'p { color: red }'");
    await until("the refusal is said", () => faults.find((one) => /style-src/.test(one)));
  });

  test("closed, it leaves no engine and no file of an audit behind", LONG, async () => {
    const engine = app.engine();
    assert.notEqual(engine.length, 0);
    await app.close();
    assert.deepEqual(alive(engine), []);
    // Nor the files of an audit, which say what is in the paper.
    assert.equal(existsSync(join(tmpdir(), kept ?? "")), false);
  });
});

test(
  "an app that crashes leaves no engine behind, and the next one removes its files",
  LONG,
  async () => {
    // What an app that crashed after an audit leaves. No process has the number 0 but Windows' own.
    const left = join(tmpdir(), "manuscript-guard-audit-0-0");
    mkdirSync(left, { recursive: true });
    for (const name of ["in-use", "audit.docx"]) writeFileSync(join(left, name), "a paper");
    const app = await RunningApp.start();
    await until("what a crash left is gone", () => (existsSync(left) ? undefined : true));
    const engine = await until("the engine runs", () => {
      const running = app.engine();
      return running.length > 0 ? running : undefined;
    });
    await app.crash();
    await until("the engine has ended", () => (alive(engine).length === 0 ? true : undefined));
  },
);
