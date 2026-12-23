// The app itself, started for a test: its window is driven through WebView2's debugging port, and
// what it keeps goes to a folder of the test's own.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { type Browser, chromium, type Page } from "playwright-core";

const PROGRAM = join(import.meta.dirname, "../../target/debug/manuscript-guard-desktop.exe");

interface Process {
  id: number;
  parent: number;
  name: string;
}

export class RunningApp {
  readonly #process: ChildProcess;
  readonly #browser: Browser;
  readonly #data: string;
  readonly page: Page;

  private constructor(process: ChildProcess, browser: Browser, page: Page, data: string) {
    this.#process = process;
    this.#browser = browser;
    this.#data = data;
    this.page = page;
  }

  static async start(): Promise<RunningApp> {
    if (!existsSync(PROGRAM)) throw new Error("the app is not built: npm run app:build");
    const data = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-"));
    const port = await freePort();
    const app = spawn(PROGRAM, {
      stdio: "inherit",
      env: {
        ...process.env,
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
      return new RunningApp(app, browser, page, data);
    } catch (error) {
      app.kill();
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

  /** Asks the window to close, as a click on its cross does. */
  async close(): Promise<void> {
    execFileSync("taskkill", ["/PID", String(this.#process.pid)]);
    await this.#ended();
  }

  /** Ends the app with no warning, as a crash does. */
  async crash(): Promise<void> {
    this.#process.kill("SIGKILL");
    await this.#ended();
  }

  async #ended(): Promise<void> {
    await until("the app has ended", () => this.#process.exitCode ?? this.#process.signalCode);
    await this.#browser.close();
    // WebView2's processes hold their files for a moment after the app has ended, and after a crash
    // its crash reporter does for minutes. What cannot be removed by then stays among the
    // computer's temporary files.
    for (let left = 20; left > 0; left--) {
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
