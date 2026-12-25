// The exact source of the programs under the GPL is published on a page of its own: a release of this
// repository that is no version of the app. Each package that carries them says that it is there.

import { createHash } from "node:crypto";
import type { Pins } from "./programs.ts";

const REPOSITORY = "BasileChretien/manuscript-guard-desktop";
const API = "https://api.github.com";

/** Every file that has to be there. */
export function sourcesOf({ pandoc, poppler }: Pins) {
  return [pandoc, poppler].flatMap(({ source = [] }) => source);
}

/** Named for the versions, and for the files: poppler can be built again without another version, and
 * the page of the build before has to stay, for the packages that carry it. */
export function tagOf(pins: Pins): string {
  const files = sourcesOf(pins).map(({ sha256 }) => sha256);
  const short = createHash("sha256").update(files.join("\n")).digest("hex").slice(0, 8);
  return `source-pandoc-${pins.pandoc.version}-poppler-${pins.poppler.version}-${short}`;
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
  const added =
    "GitHub adds two archives by itself, Source code (zip) and Source code (tar.gz): they hold the app's own code, and nothing of pandoc or poppler.";
  const table = ["| File | From | SHA-256 |", "| --- | --- | --- |", ...files].join("\n");
  return `${[what, table, added, others].join("\n\n")}\n`;
}

/** What publishes the files that are missing. Where only some are, the page is open already. */
export function commandsOf(pins: Pins, missing: string[]): { why: string; command: string }[] {
  const tag = tagOf(pins);
  const files = missing.map((name) => `release/source/${name}`).join(" ");
  if (missing.length < sourcesOf(pins).length) {
    const command = `gh release upload ${tag} --clobber ${files}`;
    return [{ why: "To add to that page what it lacks", command }];
  }
  const title = `Source of pandoc ${pins.pandoc.version} and poppler ${pins.poppler.version}`;
  return [
    {
      why: "To make that page as a draft, which only you see (once: `gh release list` shows it then)",
      command: `gh release create ${tag} --draft --latest=false --title "${title}" --notes-file release/source.md ${files}`,
    },
    {
      why: "To open it to everyone",
      command: `gh release edit ${tag} --draft=false --latest=false`,
    },
  ];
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
