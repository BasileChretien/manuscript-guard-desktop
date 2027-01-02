// A paper that follows a reporting guideline, all of it invented, and the guideline's publisher: a server on
// this computer, which gives its document as Europe PMC gives a paper's full text.

import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { readyPaper } from "./ready-paper.ts";

/** The guideline, whose items these are, in its words. */
export const GUIDED = {
  NAME: "INVENT-2026",
  IN_FULL: "Guideline for papers about people who do not exist",
  LICENCE: "CC BY 4.0, as its invented document says.",
  ANSWERS: "reporting/INVENT-2026.yaml",
  ITEMS: [
    ["Title", "1", "Say in the title that the people are invented."],
    ["Setting", "2a", "Say where the people who do not exist were counted."],
    ["Main result", "2b", "Give the mean of what was measured, with its unit."],
    ["Harms", "3", "Say what harm came to the people who took part."],
  ],
} as const;

const article = (items: readonly (readonly string[])[]) =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<article><body>",
    '<table-wrap id="T1"><table>',
    ...items.map((row) => `<tr>${row.map((one) => `<td>${one}</td>`).join("")}</tr>`),
    "</table></table-wrap>",
    "</body></article>",
  ].join("\n");

export interface Publisher {
  /** Where the guideline's document is. */
  address: string;
  /** What was asked of it. */
  asked: string[];
  /** Whether it has the document no more. */
  isGone: boolean;
  close: () => Promise<void>;
}

export async function publisher(): Promise<Publisher> {
  const its = { asked: [] as string[], isGone: false };
  const server = createServer((request, response) => {
    its.asked.push(`${request.method} ${request.url}`);
    response.writeHead(its.isGone ? 404 : 200, { "content-type": "application/xml" });
    response.end(its.isGone ? "Gone." : article(GUIDED.ITEMS));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return Object.assign(its, {
    address: `http://127.0.0.1:${port}/guideline.xml`,
    close: async () => {
      const closed = once(server, "close");
      server.close();
      server.closeAllConnections();
      await closed;
    },
  });
}

const recipe = (address: string) => `schema: manuscript-guard/recipe/1

meta:
  name: ${GUIDED.NAME}
  long_name: "${GUIDED.IN_FULL}"
  version: "2026"
  applies_to: "Invented papers"
  source_url: "https://guideline.invalid/"
  read_from: "Table 1 of an invented paper"
  retrieved_on: 2027-01-02
  retrieved_by: "a test"
  licence: "${GUIDED.LICENCE}"
  download_url: ${address}

format: jats-table
table: T1
document: invent-2026.xml
header_rows: 0
topic_column: 0
id_column: 1
text_column: 2
`;

/** Makes such a paper in this folder, whose guideline is to be had at this address. */
export async function guided(folder: string, address: string): Promise<void> {
  await readyPaper(folder);
  const recipes = join(folder, "profiles", "reporting", "recipes");
  mkdirSync(recipes, { recursive: true });
  writeFileSync(join(recipes, `${GUIDED.NAME}.recipe.yaml`), recipe(address));
  const paper = join(folder, "paper.yaml");
  writeFileSync(paper, `${readFileSync(paper, "utf8")}reporting_guideline: [${GUIDED.NAME}]\n`);
}
