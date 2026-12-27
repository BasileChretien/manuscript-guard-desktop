// Another program that has a file open and lets nobody else read it, as an antivirus or a backup can.

import { spawn } from "node:child_process";
import { once } from "node:events";

/** Holds the file until what this gives is called. */
export async function holding(path: string): Promise<() => Promise<void>> {
  const script =
    "$file = [IO.File]::Open($env:HELD, 'Open', 'Read', 'None'); 'held'; [void][Console]::In.ReadLine(); $file.Dispose()";
  const program = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, HELD: path },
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
