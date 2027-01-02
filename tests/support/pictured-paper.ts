// A paper with one figure, all of it invented: the one that is ready for a journal, with a picture of the
// ages it counted.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readyPaper } from "./ready-paper.ts";

/** Bars of these heights, in a picture that a program could have drawn. */
const svg = (...heights: number[]) =>
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">',
    '<path d="M40 20V260H380" fill="none" stroke="black"/>',
    '<text x="200" y="290" text-anchor="middle" font-family="sans-serif">Group</text>',
    ...heights.map(
      (high, at) =>
        `<rect x="${60 + at * 80}" y="${260 - high}" width="50" height="${high}" fill="teal"/>`,
    ),
    "</svg>",
  ].join("\n");

export const PICTURED = {
  FILE: "figures/ages.svg",
  RECORD: "figures/ages.review.yaml",
  CAPTION: "The ages of people who do not exist, by group.",
  ALT: "Four bars. The third group is the oldest.",
  SVG: svg(120, 150, 210, 90),
};
export const REDRAWN = svg(120, 150, 90, 210);

/** Makes such a paper in this folder. */
export async function pictured(folder: string): Promise<void> {
  await readyPaper(folder);
  mkdirSync(join(folder, "figures"), { recursive: true });
  writeFileSync(join(folder, PICTURED.FILE), PICTURED.SVG);
  writeFileSync(join(folder, "figures", "ages.guard.yaml"), `alt: ${PICTURED.ALT}\n`);
  const main = join(folder, "manuscript", "main.md");
  const text = readFileSync(main, "utf8");
  const figure = `![${PICTURED.CAPTION}](${PICTURED.FILE}){#fig:ages}`;
  writeFileSync(main, text.replace("# Discussion", `${figure}\n\n# Discussion`));
}
