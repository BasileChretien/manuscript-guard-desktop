// Another program that has a file open and lets nobody else read it, as an antivirus or a backup can.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, writeFileSync } from "node:fs";

const OPENS = "$file = [IO.File]::Open($env:HELD, 'Open', 'Read', 'None')";
const WRITES =
  "$file = [IO.File]::Open($env:HELD, 'Create', 'Write', 'None'); $bytes = [Text.UTF8Encoding]::new($false).GetBytes($env:SAYS); $file.Write($bytes, 0, $bytes.Length); $file.Flush()";

/** Holds the file until what this gives is called. With a text, it writes that file first, as a synced
 * folder does, and is never seen without holding it. */
export async function holding(path: string, says?: string): Promise<() => Promise<void>> {
  if (process.platform !== "win32") return locked(path, says);
  const script = `${says === undefined ? OPENS : WRITES}; 'held'; [void][Console]::In.ReadLine(); $file.Dispose()`;
  const program = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, HELD: path, SAYS: says ?? "" },
    stdio: ["pipe", "pipe", "inherit"],
    windowsHide: true,
  });
  const ended = once(program, "exit");
  const first = await Promise.race([once(program.stdout, "data"), ended.then(() => null)]);
  if (first === null) throw new Error(`${path} could not be held`);
  return async () => {
    program.stdin.end("\n");
    await ended;
  };
}

/** Only Windows lets a program keep a file from the others. Elsewhere nobody is given the right to read
 * it, which the engine meets in the same way. */
function locked(path: string, says?: string): () => Promise<void> {
  if (says !== undefined) writeFileSync(path, says);
  chmodSync(path, 0o000);
  return async () => chmodSync(path, 0o644);
}
