// The line the app shows is what PowerShell passes on, in the one Windows has and in the newer one.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { losesQuotes, typed } from "../../src/commands/typed.ts";

const PLAIN = [
  "set",
  "--stage=draft",
  "-v",
  "--",
  "C:\\papers\\論文.docx",
  "--out=C:\\a.b\\c.docx",
];
const HARD = [
  ...["@smith2020", "results$final.docx", "a,b", "#1", "~/x", "%PATH%", "`tick", "{x}", "(y); z"],
  ...[
    "my paper.docx",
    "the author's",
    "the author’s",
    "“so”",
    "–5 to 5",
    "a | b & c > d",
    "@{a=1}",
  ],
  ...["-a.b", "--out=C:\\my papers\\", "C:\\my papers\\\\", "C:\\papers\\"],
];

const SHELLS =
  process.platform === "win32"
    ? ["powershell.exe", "pwsh.exe"].filter((one) => spawnSync("where.exe", [one]).status === 0)
    : [];

let folder: string;
beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "manuscript-guard-typed-"));
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** What a program is given when the line is typed in this PowerShell. The line stands in a file as it is:
 * Windows Defender takes one that is encoded for a trojan's, and does not start it. */
function passedOn(shell: string, line: string[]): string[] {
  const says = "console.log(Buffer.from(JSON.stringify(process.argv.slice(1))).toString(`base64`))";
  const program = `& '${process.execPath}' -e '${says}' -- `;
  const script = program + typed(line).replace(/^manuscript-guard /, "");
  const file = join(folder, "typed.ps1");
  // Without the mark at its start, 5.1 takes the file for one in the computer's own code page.
  writeFileSync(file, `\uFEFF${script}\n`);
  const asked = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file];
  const { stdout, error } = spawnSync(shell, asked, { encoding: "utf-8" });
  if (error) throw error;
  return JSON.parse(Buffer.from(stdout.trim(), "base64").toString("utf-8"));
}

/** A folder is the same with one bar at its end or more. */
const same = (part: string) => part.replace(/\\+$/, "\\");

test.skipIf(process.platform !== "win32")("Windows has a PowerShell to ask", () => {
  expect(SHELLS).toContain("powershell.exe");
});

test.each(SHELLS)("%s passes on each part of the line as the engine gave it", (shell) => {
  const line = [...PLAIN, ...HARD];
  expect(losesQuotes(line)).toBe(false);
  expect(passedOn(shell, line).map(same)).toEqual(line.map(same));
});

test.each(SHELLS)(
  "%s keeps a quotation mark inside a value only where the app says so",
  (shell) => {
    const line = ["set", 'say "hi" now'];
    expect(losesQuotes(line)).toBe(true);
    const kept = passedOn(shell, line).join() === line.join();
    expect(kept).toBe(shell === "pwsh.exe");
  },
);
