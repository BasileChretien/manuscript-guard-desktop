// The key that a test has the app keep in Windows, taken out again.

import { spawnSync } from "node:child_process";
import { connect } from "node:net";
import { VARIABLE } from "./lab.ts";

/** What the app calls the key of a provider at this address. */
export const nameOf = (address: string) => `manuscript-guard ${VARIABLE} ${address}`;

/** Runs Windows' own tool. The name has spaces, and the tool knows it only where the name alone is in
 * quotes. Node would put the whole option in them: the tool then does nothing, and ends as if it had. */
export function cmdkey(option: string, name?: string, ...more: string[]): string {
  const asked = [name === undefined ? option : `${option}:"${name}"`, ...more];
  const { stdout, error } = spawnSync("cmdkey.exe", asked, {
    encoding: "latin1",
    windowsVerbatimArguments: true,
  });
  if (error) throw error;
  return stdout;
}

/** The addresses that Windows has a key of the tests for. */
function kept(): string[] {
  const ours = new RegExp(`${nameOf("")}(http://127\\.0\\.0\\.1:\\d+/v1)`, "g");
  return [...cmdkey("/list").matchAll(ours)].map(([, address = ""]) => address);
}

export const isKept = (address: string) => kept().includes(address);

/** Takes the key out, and looks whether it is gone, since the tool's word is not enough. */
export function forgetKey(address: string): void {
  if (!isKept(address)) return;
  cmdkey("/delete", nameOf(address));
  if (isKept(address)) throw new Error(`Windows still has the invented key for ${address}`);
}

/** Takes out what runs that were stopped have left: the keys for an address where no test answers any
 * more. Another run on this computer may need its own. */
export async function forgetLeftKeys(): Promise<void> {
  const all = kept();
  const inUse = await Promise.all(all.map(answers));
  for (const [place, address] of all.entries()) if (!inUse[place]) forgetKey(address);
}

function answers(address: string): Promise<boolean> {
  const { hostname, port } = new URL(address);
  return new Promise((says) => {
    const socket = connect(Number(port), hostname);
    socket.once("error", () => says(false));
    socket.once("connect", () => {
      socket.destroy();
      says(true);
    });
  });
}
