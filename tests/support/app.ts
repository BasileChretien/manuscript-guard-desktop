// The app itself, started for a test: its window is driven through WebView2's debugging port, and
// what it keeps goes to a folder of the test's own.

import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { type Browser, chromium, type Page } from "playwright-core";
import { OF_AGENTS } from "../../scripts/pinned-engine.ts";
import CONFIG from "../../src-tauri/tauri.conf.json" with { type: "json" };
import { ownFolder } from "./own-folder.ts";

/** The port already set for the whole machine, as CI does on its runner. */
const PORT_SET = process.env.WINDOW_PORT;
/** The app built to work on it. */
const BUILT = join(import.meta.dirname, "../../target/debug/manuscript-guard-desktop.exe");
/** The one to start: that one, or the one named, such as the name Windows gives an installed
 * package's program, which Node can start and says does not exist. */
const PROGRAM = process.env.APP_PROGRAM ?? BUILT;

interface Process {
  id: number;
  parent: number;
  name: string;
}

export class RunningApp {
  readonly #process: ChildProcess;
  readonly #browser: Browser;
  /** Where the web view keeps what is its own, to be removed with it, or `null` where a test has it. */
  readonly #data: string | null;
  readonly #port: number;
  readonly page: Page;

  private constructor(
    process: ChildProcess,
    browser: Browser,
    page: Page,
    { data, port }: { data: string | null; port: number },
  ) {
    this.#process = process;
    this.#browser = browser;
    this.#data = data;
    this.#port = port;
    this.page = page;
  }

  /** `kept` is the folder of its web view, where a test has one that stays. */
  static async start(kept?: string): Promise<RunningApp> {
    if (PROGRAM === BUILT && !existsSync(BUILT))
      throw new Error("the app is not built: npm run app:build");
    if (!PORT_SET && elevated()) {
      throw new Error(
        "WebView2 takes no environment variable from an administrator's process: run the tests from " +
          "an ordinary terminal, or set the port in the registry as .github/workflows/ci.yml does",
      );
    }
    const data = kept ?? mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-"));
    const port = PORT_SET ? Number(PORT_SET) : await freePort();
    // A test does what a person does, whoever runs it.
    const env = Object.entries(process.env).filter(
      ([name]) => !OF_AGENTS.includes(name.toUpperCase()),
    );
    const app = spawn(PROGRAM, {
      stdio: "inherit",
      env: {
        ...Object.fromEntries(env),
        WEBVIEW2_USER_DATA_FOLDER: data,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
      },
    });
    try {
      const browser = await until("the window can be driven", () =>
        chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined),
      );
      const page = await until("the window has its page", () =>
        browser
          .contexts()[0]
          ?.pages()
          .find((one) => one.url().startsWith("http://tauri.localhost")),
      );
      return new RunningApp(app, browser, page, { data: kept ? null : data, port });
    } catch (error) {
      app.kill();
      await portClosed(port).catch(() => undefined);
      throw error;
    }
  }

  /** The engine's processes: each Python the app started, or that one of these started. */
  engine(): number[] {
    const all = processes();
    const family = new Set([this.#process.pid]);
    for (let before = 0; before !== family.size; ) {
      before = family.size;
      for (const one of all) if (family.has(one.parent)) family.add(one.id);
    }
    return all.filter((one) => family.has(one.id) && /^python/i.test(one.name)).map(({ id }) => id);
  }

  /** How the web view that draws the window was started: the line of its own first process. */
  webView(): string {
    const { pid } = this.#process;
    const ask = `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid} AND Name='msedgewebview2.exe'").CommandLine`;
    const shell = ["-NoProfile", "-NonInteractive", "-Command", ask];
    return execFileSync("powershell.exe", shell, { encoding: "utf-8" }).trim();
  }

  /** The folder in which the web view keeps what is its own. It is the app's where the test could give it
   * none. The installed app is told its folder under AppData, and Windows puts what is written there in
   * the private folder of the package. */
  webViewFolder(): string {
    const line = this.webView();
    const told = /--user-data-dir="?([^"]+?)"?(?: --|$)/.exec(line)?.[1];
    if (told === undefined) throw new Error(`the web view was given no folder: ${line}`);
    return basename(dirname(told)) === CONFIG.identifier
      ? join(ownFolder(dirname(told)), basename(told))
      : told;
  }

  /** Asks the window to close, as a click on its cross does. */
  async close(): Promise<void> {
    const close = await this.readyToClose();
    await close();
  }

  /** The same, for a test in which the moment counts: what this gives closes the window at once. */
  async readyToClose(): Promise<() => Promise<void>> {
    const script = join(import.meta.dirname, "close-window.ps1");
    const shell = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
    const program = spawn("powershell.exe", [...shell, "-Id", String(this.#process.pid)], {
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    });
    const ended = once(program, "exit");
    const first = await Promise.race([once(program.stdout, "data"), ended.then(() => null)]);
    if (first === null) throw new Error("the script that closes the window did not start");
    return async () => {
      program.stdin.end("\n");
      const [code] = await ended;
      if (code !== 0) throw new Error("the window could not be asked to close");
      await this.#ended().catch((error) => {
        throw new Error(`${error.message}. Still there: ${this.#left()}`);
      });
    };
  }

  /** The app and what it started, where they still run, and whether its window answers. */
  #left(): string {
    const { pid } = this.#process;
    const ask = `(Get-Process -Id ${pid}) | Select-Object Responding, MainWindowTitle, CPU | Out-String`;
    const shell = ["-NoProfile", "-NonInteractive", "-Command", ask];
    const window = spawnSync("powershell.exe", shell, { encoding: "utf-8" }).stdout.trim();
    const started = processes().filter((one) => one.parent === pid);
    return `${window}; started: ${started.map((one) => one.name).join(", ")}`;
  }

  /** Ends the app with no warning, as a crash does. */
  async crash(): Promise<void> {
    this.#process.kill("SIGKILL");
    await this.#ended();
  }

  async #ended(): Promise<void> {
    await until("the app has ended", () => this.#process.exitCode ?? this.#process.signalCode);
    await this.#browser.close();
    await portClosed(this.#port);
    // WebView2's processes hold their files for a moment after the app has ended, and after a crash
    // its crash reporter does for minutes. What cannot be removed by then stays among the
    // computer's temporary files.
    for (let left = 20; this.#data !== null && left > 0; left--) {
      try {
        rmSync(this.#data, { recursive: true, force: true });
        return;
      } catch {
        await pause(250);
      }
    }
  }
}

/** Those of `ids` that still run. */
export function alive(ids: readonly number[]): number[] {
  const running = new Set(processes().map(({ id }) => id));
  return ids.filter((id) => running.has(id));
}

/** What `look` gives, as soon as it gives something. */
export async function until<T>(
  what: string,
  look: () => T | undefined | null | Promise<T | undefined | null>,
): Promise<T> {
  const end = Date.now() + 60_000;
  while (Date.now() < end) {
    const found = await look();
    if (found !== undefined && found !== null) return found;
    await pause(250);
  }
  throw new Error(`waited a minute, and it is not so: ${what}`);
}

function processes(): Process[] {
  const ask =
    "Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name | ForEach-Object { " +
    "[pscustomobject]@{ id = $_.ProcessId; parent = $_.ParentProcessId; name = $_.Name } } | " +
    "ConvertTo-Json -Compress";
  const shell = ["-NoProfile", "-NonInteractive", "-Command", ask];
  return JSON.parse(execFileSync("powershell.exe", shell, { encoding: "utf-8" }));
}

/** Whether this process runs as an administrator: its integrity level is high, or the system's. */
function elevated(): boolean {
  // By its path: Git has a `whoami` of its own, which may come first.
  const whoami = join(process.env.SystemRoot ?? "C:/Windows", "System32/whoami.exe");
  const groups = execFileSync(whoami, ["/groups", "/fo", "csv"], { encoding: "utf-8" });
  return /S-1-16-(12288|16384)/.test(groups);
}

/** Comes back once the window of an app that has ended no longer answers: the next app may have the
 * same port, and must not be taken for that one. */
async function portClosed(port: number): Promise<void> {
  await until("the window's port is closed", async () => !(await answers(port)) || null);
}

function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1")
      .once("connect", () => {
        socket.destroy();
        resolve(true);
      })
      .once("error", () => resolve(false));
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("Windows gave no port"));
      });
    });
  });
}
