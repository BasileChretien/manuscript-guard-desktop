// The exact source of the programs under the GPL is published on a page of its own: a release of this
// repository that holds nothing else, and is named for their versions. Each package that carries those
// versions says that it is there.

import type { Pins } from "./programs.ts";

const REPOSITORY = "BasileChretien/manuscript-guard-desktop";
const API = "https://api.github.com";

/** Every file that has to be there. */
export function sourcesOf({ pandoc, poppler }: Pins) {
  return [pandoc, poppler].flatMap(({ source = [] }) => source);
}

export function tagOf({ pandoc, poppler }: Pins): string {
  return `source-pandoc-${pandoc.version}-poppler-${poppler.version}`;
}

export function pageOf(pins: Pins): string {
  return `https://github.com/${REPOSITORY}/releases/tag/${tagOf(pins)}`;
}

/** What that page says. GitHub keeps each end of a line there, so a paragraph is one line. */
export function notesOf(pins: Pins): string {
  const { pandoc, poppler } = pins;
  const what = [
    "This is no version of the app. It is the source of two programs that its package carries, both",
    `under the GNU General Public License: pandoc ${pandoc.version} and poppler ${poppler.version}.`,
    "Each file is as its own project published it, at the address given.",
  ].join(" ");
  const files = sourcesOf(pins).map(
    ({ name, url, sha256 }) => `| ${name} | ${url} | \`${sha256}\` |`,
  );
  const others =
    "`licences.txt`, in the package, says where the source of the Haskell libraries inside pandoc is.";
  const table = ["| File | From | SHA-256 |", "| --- | --- | --- |", ...files].join("\n");
  return `${[what, table, others].join("\n\n")}\n`;
}

/** The names of the files that are not published, or not whole. Throws when GitHub does not say. */
export async function unpublished(pins: Pins, api = API): Promise<string[]> {
  const answer = await fetch(`${api}/repos/${REPOSITORY}/releases/tags/${tagOf(pins)}`);
  // GitHub says of a draft that it is not there.
  if (!answer.ok && answer.status !== 404) {
    throw new Error(`GitHub does not say what is on ${pageOf(pins)}: ${answer.status}`);
  }
  const { assets = [] }: { assets?: { name: string; digest: string | null; state: string }[] } =
    answer.ok ? await answer.json() : {};
  const whole = assets.filter(({ state }) => state === "uploaded");
  const there = new Set(whole.map(({ name, digest }) => `${name} ${digest}`));
  return sourcesOf(pins)
    .filter(({ name, sha256 }) => !there.has(`${name} sha256:${sha256}`))
    .map(({ name }) => name);
}
