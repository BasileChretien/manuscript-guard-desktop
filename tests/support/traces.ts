// Where the words of a paper are, among what the app and its engine have written.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What is under this folder. What goes while this looks is not. */
function within(folder: string): string[] {
  try {
    return readdirSync(folder, { withFileTypes: true }).flatMap((one) => {
      const path = join(folder, one.name);
      return one.isDirectory() ? [path, ...within(path)] : [path];
    });
  } catch {
    return [];
  }
}

function holds(file: string, words: readonly string[]): boolean {
  if (words.some((one) => file.includes(one))) return true;
  try {
    const text = readFileSync(file);
    return words.some(
      (one) =>
        text.includes(Buffer.from(one, "utf-8")) || text.includes(Buffer.from(one, "utf-16le")),
    );
  } catch {
    return false;
  }
}

/** Each file or folder in these with one of these words in its name or its text. */
export function traces(words: readonly string[], folders: readonly string[]): string[] {
  return [...new Set(folders.flatMap(within))].filter((one) => holds(one, words));
}
