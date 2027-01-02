// The app as a person starts it: its window, its shell and the pinned engine together.

import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { promisify } from "node:util";
import map from "../../engine/app-map.json" with { type: "json" };
import { alive, RunningApp, until } from "../support/app.ts";
import { inUse } from "../support/in-use.ts";
import { forgetKey, forgetLeftKeys, isKept } from "../support/kept-key.ts";
import { Lab } from "../support/lab.ts";
import { ownFolder } from "../support/own-folder.ts";
import { APP_HAS_PANDOC } from "../support/pandoc.ts";
import { readable as isReadable } from "../support/readable.ts";
import { traces } from "../support/traces.ts";
import { wordsOf } from "../support/word.ts";

const LONG = { timeout: 120_000 };
/** For a test that waits for the engine to read a project four times. */
const LONGER = { timeout: 300_000 };

/** What the shell gives of the texts that were not saved. */
interface Held {
  copies: { project: string; file: string; digest: string; text: string; kept: number }[];
  unread: number;
}

/** And of the versions the person did not take. */
interface Aside {
  versions: (Held["copies"][number] & { whose: string })[];
  unread: number;
}

/** Where the temporary files of this test, of the app and of its engine are, so that all that they write
 * can be searched. The app that is installed is tried on a machine of its own, and has the computer's. */
const temporary = process.env.APP_PROGRAM ? realpathSync.native(tmpdir()) : ownTemporary();

function ownTemporary(): string {
  const own = mkdtempSync(join(realpathSync.native(tmpdir()), "manuscript-guard-app-"));
  for (const name of ["TEMP", "TMP"]) process.env[name] = own;
  // Where the engine keeps which paper is in use.
  process.env.MANUSCRIPT_GUARD_HOLDS = join(own, "holds");
  after(() => {
    // After a crash the web view's crash reporter holds a file for minutes. That stays.
    for (const one of readdirSync(own)) {
      try {
        rmSync(join(own, one), { recursive: true, force: true });
      } catch {}
    }
  });
  return own;
}

/** What the app remembers goes here, and not among what the app of whoever runs the tests does. */
const settings = mkdtempSync(join(temporary, "manuscript-guard-settings-"));
process.env.MANUSCRIPT_GUARD_SETTINGS = settings;
after(() => rmSync(settings, { recursive: true, force: true }));

describe("the app", () => {
  let app: RunningApp;
  const heading = (name: RegExp) => app.page.getByRole("heading", { level: 1, name });
  const press = (name: string | RegExp) => app.page.getByRole("button", { name }).first().click();

  /** What the window's console says is wrong, on every screen the tests below go through. What the
   * content policy refuses is said there too. */
  const faults: string[] = [];

  before(async () => {
    await forgetLeftKeys();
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

  /** Starts the engine's language server from the window, as the page for writing does, and gives its
   * number and what it first answers: what it can do. */
  const startLanguageServer = async () => {
    const answer = await app.page.evaluate(`new Promise((resolve, reject) => {
      const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
      let server;
      const heard = ({ message }) => {
        if (message?.kind === "message") resolve({ server, said: message.text });
        if (message?.kind === "ended") reject(new Error(JSON.stringify(message)));
      };
      const events = "__CHANNEL__:" + transformCallback(heard);
      const params = { processId: null, rootUri: null, capabilities: {} };
      const message = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params });
      invoke("language_page")
        .then((page) => invoke("language_start", { page, events }))
        .then((number) => {
          server = number;
          return invoke("language_send", { server, message });
        })
        .catch(reject);
    })`);
    const { server, said } = answer as { server: number; said: string };
    return { server, result: JSON.parse(said).result };
  };

  test("the language server runs beside the engine, and ends without it", LONG, async () => {
    const engine = app.engine();
    const { server, result } = await startLanguageServer();
    assert.equal(result.serverInfo.name, "manuscript-guard");
    const language = app.engine().filter((id) => !engine.includes(id));
    assert.notEqual(language.length, 0);
    assert.deepEqual(alive(engine), engine);
    const stop = (server: number) =>
      app.page.evaluate(
        `window.__TAURI_INTERNALS__.invoke('language_stop', { server: ${server} })`,
      );
    // One that is not the one that runs is no longer there to stop.
    await stop(server - 1);
    assert.deepEqual(alive(language), language);
    await stop(server);
    assert.deepEqual(alive(language), []);
    assert.deepEqual(alive(engine), engine);
  });

  test("a page loaded again has one engine, and no language server", LONG, async () => {
    await startLanguageServer();
    const first = app.engine();
    assert.notEqual(first.length, 0);
    await app.page.reload();
    await heading(/ready/i).waitFor(LONG);
    assert.deepEqual(alive(first), []);
  });

  test("a page that is left as it starts language servers leaves none", LONG, async () => {
    const { length } = app.engine();
    // Nothing is waited for: the shell has some of these calls before the page is gone, and some after.
    await app.page.evaluate(`(async () => {
      const { invoke, transformCallback } = window.__TAURI_INTERNALS__;
      const page = await invoke("language_page");
      for (let time = 0; time < 40; time++) {
        const events = "__CHANNEL__:" + transformCallback(() => {});
        void invoke("language_start", { page, events }).catch(() => {});
      }
      setTimeout(() => location.reload());
    })()`);
    await heading(/ready/i).waitFor(LONG);
    await until("only the engine runs", () => app.engine().length === length || undefined);
    // And none that was slow to start comes after.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal(app.engine().length, length);
  });

  /** Whether everyone can read and use what the window shows now, in light and in dark. */
  const readable = (what: string) => isReadable(app.page, what);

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
    await app.page.getByText("manuscript-guard stages", { exact: true }).waitFor();
    await press("Run");
    await app.page.getByText("It finished without an error.").waitFor(LONG);
    assert.equal(await app.page.evaluate("document.activeElement.textContent"), "Run");
    assert.match(
      await app.page.getByRole("main").innerText(),
      /manuscript-guard stages[\s\S]*submission/,
    );
    await readable("a run that has ended");
  });

  test(
    "a tool waits for an AI agent's, and is refused beside another window's",
    LONG,
    async (t) => {
      const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
      await press("All tools");
      await app.page.getByRole("searchbox").fill("each stage means");
      await press(/^stages /);
      await app.page.getByLabel(/^Folder to work in/).fill(folder);
      const agent = await inUse(folder, { command: "bind", by: "agent" });
      // One that is held after a failure would keep the whole run from ending.
      t.after(agent);
      await press("Run");
      await app.page.getByText(/^It has not started\. An AI agent runs bind /).waitFor(LONG);
      await readable("a run that waits for an agent's tool");
      await agent();
      await app.page.getByText("It finished without an error.").waitFor(LONG);
      const other = await inUse(folder, { command: "build", by: "person" });
      t.after(other);
      await press("Run");
      const refused =
        /^It did not run, because build is under way, or waits its turn, in the same paper or folder, in another/;
      await app.page.getByText(refused).waitFor(LONG);
      await other();
      rmSync(folder, { recursive: true, force: true });
    },
  );

  test(
    "a tool that sends something says what before it runs, and a no runs nothing",
    LONG,
    async () => {
      await press("All tools");
      await app.page.getByRole("searchbox").fill("");
      await press(/^search /);
      await app.page.getByLabel(/^query/).fill("an invented topic");
      await press("Run");
      const question = app.page.getByRole("alertdialog");
      await question.getByText("It may send something off this computer.").waitFor();
      await readable("the question");
      await press("Not now");
      await question.waitFor({ state: "hidden" });
      assert.equal(await app.page.getByText("Running.").count(), 0);
    },
  );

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
    const found = app.page.getByRole("list", { name: "What it found" });
    await found.waitFor(LONG);
    assert.match(
      await found.innerText(),
      /^Fix now\s+Numbers in the outputs\s+45 is in no output given\s+paper\.md \(line 3\)/,
    );
    await readable("what was found");
    rmSync(folder, { recursive: true, force: true });
  });

  /** Answers the window in which Windows asks where a copy goes, and sees that it is there. */
  const saveAs = async (path: string, says: string | RegExp = "It is saved.") => {
    const script = join(import.meta.dirname, "../support/save-as.ps1");
    const shell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
    const proposed = execFileSync("powershell.exe", [...shell, "-Path", path], {
      encoding: "utf8",
    });
    await app.page.getByText(says).waitFor();
    const documents = join(homedir(), "Documents");
    const there = existsSync(documents) ? readdirSync(documents) : [];
    assert.ok(
      existsSync(path),
      `Saved, and not as ${path}. The window proposed ${proposed.trim()}. In Documents: ${there.filter((one) => /audit|report/.test(one))}`,
    );
  };

  /** The folders that audits have among the computer's temporary files. */
  const auditFolders = () =>
    readdirSync(tmpdir()).filter((one) => one.startsWith("manuscript-guard-audit-"));
  test(
    "a paper that a journal sent is kept, read and compared in its folder, and then deleted",
    LONGER,
    async () => {
      const place = mkdtempSync(join(temporary, "manuscript-guard-desktop-論文-"));
      const sent = mkdtempSync(join(temporary, "manuscript-guard-desktop-sent-"));
      const at = (name: string) => join(sent, name);
      // Words that are nowhere else: one in the paper, one in the name of its folder.
      const [drug, called] = ["Zylquorbane", "Review Quorvex"];
      const folder = join(place, called);
      const version = (others: number) =>
        `# Results\n\nOf 120 patients on ${drug}, 45 fell (Table 1).\n\nTable 1. Falls by arm.\n\n| Arm | Falls |\n|---|---|\n| ${drug} | 20 |\n| Others | ${others} |\n`;
      writeFileSync(at("v1.md"), version(24));
      writeFileSync(at("v2.md"), version(25));
      // The engine numbers them where there are two or more.
      writeFileSync(
        at("mine.txt"),
        "1. Table 1: the rows do not add up to the total.\n2. Say who counted the falls.\n",
      );
      const say = (words: string) => app.page.getByText(words, { exact: true }).click();
      const press = (name: string | RegExp) =>
        app.page.getByRole("button", { name, exact: true }).click();
      const searched = [temporary, ownFolder(settings), app.webViewFolder()];
      const beyond = () =>
        traces([drug, called], searched).filter(
          (one) => !one.startsWith(sent) && !one.startsWith(folder),
        );

      const elsewhere = auditFolders();
      const menu = app.page.getByRole("navigation", { name: "Menu" });
      await menu.getByRole("button", { name: "Audit a paper" }).click();
      await say("Somebody else’s, sent to me to review");
      await app.page.getByLabel(/^The paper/).fill(at("v1.md"));
      await app.page.getByLabel(/^Where to keep it/).fill(place);
      await app.page.getByLabel(/^What to call its folder/).fill(called);
      await press("Keep the paper there");
      await app.page.getByRole("heading", { name: "A paper you were sent" }).waitFor(LONG);
      await readable("the folder of somebody else's paper");
      await press("Audit the paper");
      await app.page.getByRole("list", { name: "What it found" }).waitFor(LONG);
      // The files of the audit are in the paper's folder, and none is among the temporary ones.
      assert.deepEqual(auditFolders(), elsewhere);
      const own = readdirSync(folder).filter((one) => one.startsWith("manuscript-guard-audit-"));
      assert.equal(own.length, 1);
      assert.deepEqual(readdirSync(join(folder, own[0] ?? "")).sort(), [
        ...["audit.pdf", "draft.docx", "in-use"],
      ]);

      await say("Add the revised version, the authors’ letter or your comments");
      await app.page.getByLabel(/^The revised version of/).fill(at("v2.md"));
      await app.page.getByLabel(/^Your own comments/).fill(at("mine.txt"));
      await press("Add to the folder");
      await press("Compare the two versions");
      await app.page.getByRole("heading", { name: "What the comparison found" }).waitFor(LONG);
      assert.match(await app.page.getByRole("main").innerText(), /comment 1: it names Table 1/);
      await readable("what a comparison found");
      await press("Start my report");
      // Under a name that is no Word file's it is not opened, so Word does not start here. It is there all
      // the same, and the page says both.
      await saveAs(join(folder, "報告.txt"), /^It is saved, but it was not opened/);
      assert.match(wordsOf(join(folder, "報告.txt")), /'24' in v1, '25' in v2/);
      await readable("the start of a report that was not opened");
      await app.page.getByText("報告.txt", { exact: true }).waitFor(LONG);

      // The list of the papers that were sent names its folder, and nothing else has a word of it.
      assert.deepEqual(beyond(), [join(ownFolder(settings), "settings.json")]);
      await press("My review is sent");
      const question = app.page.getByRole("alertdialog");
      await question.getByText(/報告\.txt/).waitFor(LONG);
      await readable("the question whether the paper is deleted");
      await press("Keep it for the next round");
      assert.ok(existsSync(join(folder, "version-2", "v2.md")));
      // Nobody wrote in the app's own files, so they went.
      const audits = () =>
        readdirSync(folder).filter((one) => one.startsWith("manuscript-guard-audit-"));
      assert.deepEqual(audits(), []);
      // The start of a report that the person goes on with, in the folder of the audit, stays.
      await press("Compare the two versions");
      const draft = await until("the start of a report is there", () => {
        const at = join(folder, audits()[0] ?? "", "draft.docx");
        return existsSync(at) ? at : undefined;
      });
      await app.page.getByRole("heading", { name: "What the comparison found" }).waitFor(LONG);
      await until("the app has noted what the engine wrote", () =>
        statSync(join(draft, "..", "in-use")).size > 0 ? true : undefined,
      );
      writeFileSync(draft, "My own judgement.");
      await press("My review is sent");
      await question.getByText(/draft\.docx/).waitFor(LONG);
      assert.doesNotMatch(await question.innerText(), /in-use/);
      await press("Keep it for the next round");
      assert.equal(readFileSync(draft, "utf-8"), "My own judgement.");
      await app.page
        .getByRole("listitem")
        .filter({ hasText: /draft\.docx/ })
        .waitFor(LONG);
      await press("My review is sent");
      await press("Delete it for good");
      await app.page.getByText(/^The paper is deleted, with its folder/).waitFor(LONG);
      await readable("a paper that is deleted");
      assert.deepEqual(readdirSync(place), []);
      await until("no list names it any more", () => (beyond().length === 0 ? true : undefined));
      // What was chosen is the person's own to delete, as the page says.
      assert.ok(existsSync(at("v1.md")));
      for (const one of [place, sent]) rmSync(one, { recursive: true, force: true });
    },
  );

  /** That of the audit below. */
  let kept: string | undefined;

  test("a paper is audited from its own screen, and its report is saved", LONG, async () => {
    const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    writeFileSync(join(folder, "paper.md"), "# Results\n\nOf 120 patients, 45 improved.\n");
    writeFileSync(join(folder, "results.csv"), "group,n,improved\nall,120,46\n");
    await press("Audit a paper");
    await heading(/^Audit a paper$/).waitFor();
    await readable("the page that asks whose paper it is");
    await app.page.getByText("Somebody else’s, sent to me to review", { exact: true }).click();
    await readable("the form that keeps a paper for a reviewer");
    await app.page.getByText("Mine", { exact: true }).click();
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
    await saveAs(report);
    assert.equal(readFileSync(report).subarray(0, 5).toString(), "%PDF-");
    await readable("an audit that has ended");
    rmSync(folder, { recursive: true, force: true });
  });

  test("a project is opened, and checked again when a file in it changes", LONGER, async () => {
    const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    const manuscript = join(folder, "manuscript", "main.md");
    mkdirSync(join(folder, "manuscript"));
    writeFileSync(
      join(folder, "paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\nstage: drafting\n",
    );
    writeFileSync(manuscript, "# Results\n\nOf 120 patients, 45 improved.\n");
    // Without a list of references the engine builds nothing, not even a draft.
    mkdirSync(join(folder, "literature"));
    writeFileSync(join(folder, "literature", "references.bib"), "");
    await press("Your project");
    await heading(/^Open a project$/).waitFor();
    await readable("the form of a project");
    await app.page.getByLabel(/^The project’s folder/).fill(folder);
    await press("Open the project");
    const found = app.page.getByRole("list", { name: "What it found" });
    const still = app.page.getByText(/^This is how the project is now/);
    // One run of the engine says both what was found and what to do now.
    const second = app.page.getByText(/^Working out what to do now/).waitFor(LONG);
    await Promise.race([still.waitFor(LONG), second.then(() => assert.fail("It ran `next` too."))]);
    assert.match(await found.innerText(), /45/);
    await app.page.getByRole("region", { name: "What to do now" }).waitFor();
    await readable("a project");
    // An editor saves the file, and nobody touches the app.
    writeFileSync(manuscript, "# Results\n\nMost of the patients improved.\n");
    await app.page
      .getByText(/^This is from before the last change/)
      .first()
      .waitFor(LONG);
    await still.waitFor(LONG);
    assert.doesNotMatch(await found.innerText(), /45/);
    // The app's own check does not start another.
    await new Promise((resolve) => setTimeout(resolve, 3000));
    assert.equal(await still.isVisible(), true);

    await press("Build the paper");
    await heading(/^Build the paper$/).waitFor();
    await readable("the page that builds a paper");
    await press("Build it");
    // This small project lacks much of what the engine asks of one at its stage.
    const draft = app.page.getByRole("button", { name: "Build a draft all the same" });
    await draft.waitFor(LONG);
    await readable("a paper that was not built");
    assert.equal(existsSync(join(folder, "build", "manuscript.UNCHECKED.docx")), false);
    await draft.click();
    if (APP_HAS_PANDOC) {
      const built = app.page.getByRole("list", { name: "What was built" });
      await built.waitFor(LONG);
      await readable("a draft that was built");
      const word = join(folder, "build", "manuscript.UNCHECKED.docx");
      assert.equal(readFileSync(word).subarray(0, 2).toString(), "PK");
      const refused = app.page.getByRole("region", { name: /^Windows could not open it/ });
      if (process.env.CI) {
        // This opens a window of the Explorer, so not on the computer of whoever runs the test.
        await press("Show manuscript.UNCHECKED.docx in its folder");
        await new Promise((resolve) => setTimeout(resolve, 3000));
        assert.equal(await refused.isVisible(), false);
      }
      // Nor is Word opened there: the file is gone, and Windows says so.
      rmSync(word);
      await press("Open manuscript.UNCHECKED.docx");
      await refused.waitFor();
    } else {
      const why = app.page.getByRole("list", { name: "Why there is none" });
      await why.getByText(/pandoc is not on PATH/).waitFor(LONG);
      assert.equal(await draft.isVisible(), false);
    }
    await press("Back to the project");
    await still.waitFor(LONG);

    await press("Open another project");
    const before = app.page.getByRole("list", { name: "Projects you opened" });
    assert.ok((await before.innerText()).includes(basename(folder)));
    await readable("the projects opened before");
    rmSync(folder, { recursive: true, force: true });
    await press("Audit a paper");
  });

  // It moves the pointer, so not on a computer somebody works at.
  const unattended = { ...LONG, skip: !process.env.CI };
  test("a paper that is dropped on the window is put in the form", unattended, async () => {
    const folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    // It is named and not opened. A Markdown file would be taken for results beside a paper.
    const paper = join(folder, "dropped.docx");
    writeFileSync(paper, "");
    // The audit before left its own paper in the form, and its results.
    const field = app.page.getByLabel(/^The paper/);
    const results = app.page.getByLabel(/^The results of the analysis/);
    await press("Audit a paper");
    await field.fill(join(folder, "before.docx"));
    await results.fill(join(folder, "before.csv"));
    const script = join(import.meta.dirname, "../support/drag.ps1");
    const shell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
    const dragged = promisify(execFile)("powershell.exe", [...shell, "-Path", paper], {
      timeout: 60_000,
    });
    await app.page.getByText(/^Drop the paper here/).waitFor({ timeout: 60_000 });
    await readable("a file held over the window");
    const { stdout } = await dragged;
    const named = join(basename(folder), "dropped.docx");
    await until(`${named} is in the form, and the drag ended with ${stdout.trim()}`, async () =>
      (await field.inputValue()).endsWith(named) ? true : undefined,
    );
    assert.equal(await results.inputValue(), "");
    assert.equal(await app.page.getByText(/^Drop the paper here/).count(), 0);
    await field.fill("");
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

  /** An author answers the first point of the panel, takes that back, and leaves it as it is. */
  const answered = async (lab: Lab) => {
    const answers = () => {
      const records = join(lab.folder, "review", "round-1");
      const all = readdirSync(records).map((one) => readFileSync(join(records, one), "utf-8"));
      return all.join("\n").match(/^ +(resolution|overridden(_by)?): .*/gm) ?? [];
    };
    await press(/^Answer this point/);
    const form = app.page.getByRole("form", { name: /^Your answer to/ });
    await form.getByText("I changed the text").click();
    await form.getByLabel("What was done").fill("We say it in the Methods.");
    await readable("the form of an answer");
    await form.getByRole("button", { name: "Save the answer" }).click();
    await app.page.getByText("Your answer is in the reader’s record.").waitFor(LONG);
    assert.deepEqual(answers(), ["  resolution: We say it in the Methods."]);
    await press(/^Take the answer back/);
    await form.getByText("I leave it as it is").click(LONG);
    assert.deepEqual(answers(), []);
    await form.getByLabel("Why it is left as it is").fill("It is in the protocol.");
    await form.getByRole("button", { name: /Who decides this/ }).click(LONG);
    await app.page.getByRole("option", { name: "Ada Example" }).click();
    await readable("who leaves a point as it is");
    await form.getByRole("button", { name: "Save the answer" }).click();
    await app.page.getByText("Your answer is in the reader’s record.").waitFor(LONG);
    assert.deepEqual(answers(), [
      "  overridden: It is in the protocol.",
      "  overridden_by: Ada Example",
    ]);
    await readable("a point with its answer");
    // The app reads the rest again by itself, in the paper's folder. Once this is read, that has ended.
    await press("Read it again");
    const reading = app.page.getByText("The engine is reading what they wrote.");
    await reading.waitFor();
    await reading.waitFor({ state: "detached", ...LONG });
  };

  test("a paper is sent to its panel on a yes, with the key its author typed", LONGER, async () => {
    const lab = await Lab.open();
    lab.authors({ given: "Ada", family: "Example", orcid: "0000-0002-1825-0097" });
    try {
      await press("Review panel");
      await app.page.getByLabel(/^Folder of the paper/).fill(lab.folder);
      const settings = () => readFileSync(join(lab.folder, "paper.yaml"), "utf-8");
      const before = settings();
      await press("Show the list");
      const list = app.page.getByRole("list", { name: "The models that read it" });
      await list.getByText("lab/a-model").waitFor(LONG);
      await app.page.getByRole("button", { name: /Provider/ }).click();
      await app.page.getByRole("option", { name: "lab" }).click();
      await app.page.getByLabel(/^Model/).fill("another");
      await press("Add this model");
      await app.page.getByText(/^Added to the paper’s list/).waitFor(LONG);
      assert.match(settings(), /models: .*lab\/a-model.*lab\/another/);
      await readable("the models that read a paper");
      await press("Remove lab/another");
      await app.page.getByText(/^Taken off the paper’s list/).waitFor(LONG);
      assert.deepEqual(settings().match(/lab\/[a-z-]+/g), before.match(/lab\/[a-z-]+/g));
      await press("See what would be sent");
      const to = app.page.getByRole("region", { name: "lab" });
      await to.waitFor(LONG);
      await readable("what would be sent");
      await press("Add a key for lab");
      await app.page.getByLabel("Your key for lab").fill("invented-key-of-nobody");
      await press("Keep this key");
      await to.getByText("Windows keeps your key.").waitFor(LONG);
      assert.ok(isKept(lab.address));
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
      // The engine then reads what they wrote, and works in the paper's folder until it has.
      await app.page.getByText(/^1 round was read/).waitFor(LONG);
      await app.page.getByText("Say what was counted.").first().waitFor();
      await readable("a panel that has read, with what it wrote");
      await answered(lab);
      await press("Audit a paper");
    } finally {
      lab.close();
      // The key is of this test alone, and does not stay in Windows.
      forgetKey(lab.address);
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
    await startLanguageServer();
    const engine = app.engine();
    assert.notEqual(engine.length, 0);
    await app.close();
    assert.deepEqual(alive(engine), []);
    // Nor the files of an audit, which say what is in the paper.
    assert.equal(existsSync(join(tmpdir(), kept ?? "")), false);
  });
});

test(
  "an app that crashes leaves no engine behind, and the next one removes its files and knows the projects",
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
    const projects = app.page.getByRole("list", { name: "Projects you opened" });
    await projects.waitFor(LONG);
    assert.match(await projects.innerText(), /manuscript-guard-desktop-論文-/);
    await app.crash();
    await until("the engine has ended", () => (alive(engine).length === 0 ? true : undefined));
  },
);

test(
  "after a crash the text that was not saved is there, and so is a version that was not taken",
  LONG,
  async () => {
    const project = "C:\\papers\\論文";
    const typed = (file: string) => ({
      project,
      file,
      digest: "d1",
      text: `# 結果 of ${file}\r\n\n😀`,
    });
    const ask = (app: RunningApp, command: string, given: object = {}) =>
      app.page.evaluate(
        `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(given)})`,
      );
    const before = Date.now();
    const crashed = await RunningApp.start();
    await ask(crashed, "unsaved_keep", { typed: typed("main.md") });
    await ask(crashed, "unsaved_keep", { typed: typed("supplement.md") });
    await ask(crashed, "unsaved_drop", { project, file: "supplement.md" });
    await ask(crashed, "aside_keep", { typed: typed("main.md"), whose: "mine" });
    await ask(crashed, "aside_keep", { typed: typed("main.md"), whose: "file" });
    await crashed.crash();
    const app = await RunningApp.start();
    try {
      const { copies, unread } = (await ask(app, "unsaved_held")) as Held;
      assert.equal(unread, 0);
      assert.deepEqual(
        copies.map(({ kept, ...copy }) => copy),
        [typed("main.md")],
      );
      assert.ok(copies.every(({ kept }) => kept >= before && kept <= Date.now()));
      await ask(app, "unsaved_drop", { project, file: "main.md" });
      assert.deepEqual(await ask(app, "unsaved_held"), { copies: [], unread: 0, busy: 0 });
      // It stays when the text is saved.
      const aside = (await ask(app, "aside_held")) as Aside;
      assert.deepEqual(
        aside.versions.map(({ kept, ...version }) => version),
        ["file", "mine"].map((whose) => ({ ...typed("main.md"), whose })),
      );
      const [{ kept } = { kept: 0 }] = aside.versions;
      await ask(app, "aside_drop", { project, file: "main.md", kept });
      const { versions } = (await ask(app, "aside_held")) as Aside;
      assert.deepEqual(
        versions.map(({ whose }) => whose),
        ["mine"],
      );
    } finally {
      await app.crash();
    }
  },
);
