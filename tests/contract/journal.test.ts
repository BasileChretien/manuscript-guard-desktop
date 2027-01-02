// The rules of a journal against the engine: that the app knows each rule the engine asks about, that what
// is filled in of each is what the engine takes, and that a person's word is written of what was shown.

import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { canSay, JOURNAL } from "../../src/journal/command.ts";
import { type Of, RulesOf, standingOf } from "../../src/journal/journal.ts";
import { RULES, type RuleName, type Typed, valuesOf } from "../../src/journal/rules.ts";
import { journalOf } from "../../src/journal/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { project, settled } from "../support/ai-use.ts";
import { providersWith } from "../support/journal-proposals.ts";

const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const kept = join(home, "kept");
const paper = join(home, "論文 1");
const PROFILE = "profiles/journals/a-journal.yaml";
const SOURCE = "profiles/journals/sources/a-journal.txt";
const AUTHORS = `schema: manuscript-guard/authors/1
affiliations: [{id: a1, text: "An invented department, Nowhere", country: Japan}]
authors:
  - {given: Ada, family: Example, affiliations: [a1], corresponding: true, equal_contribution: false, email: ada@invalid.example}
`;

/** What is filled in of each rule, and the sentence of the page it is from. */
const FILLED: Record<RuleName, [Typed, string]> = {
  ...limits("limits", [
    ...["abstract_words", "main_text_words", "total_words", "title_characters", "references"],
    ...["figures", "tables", "display_items", "keywords", "authors"],
  ]),
  "structure.required_sections": [{ value: "Methods\nResults" }, "headings Methods and Results"],
  "structure.abstract_structured": [{ value: "yes" }, "The abstract has headings of its own"],
  "structure.abstract_headings": [{ value: "Aim\nFindings" }, "The headings are Aim and Findings"],
  "structure.abstract_title": [{ value: "Summary" }, "The abstract is called Summary here"],
  ...Object.fromEntries(
    [
      ...["funding", "competing-interests", "ethics", "consent", "data-availability"],
      ...["author-contributions", "trial-registration", "use-of-ai"],
    ].map((one) => [
      `required_statements.${one}`,
      [{ statement: `About ${one}` }, `There is a section About ${one}`],
    ]),
  ),
  references: [
    { style_name: "Vancouver", numbered: "numbered" },
    "Cite in the Vancouver style, numbered",
  ],
  "submission.main_document": [{ value: "docx\npdf" }, "Send a docx or a pdf"],
  english_variant: [{ value: "en-GB" }, "Write in British English"],
  blinding: [{ value: "double" }, "The review is double blind"],
  reporting_guidelines: [{ value: "STROBE" }, "Follow the STROBE checklist"],
  "boxes.highlights": [
    { heading: "Highlights", required: "yes", items_min: "3", items_max: "5", file: "separate" },
    "Highlights are 3 to 5 points in a file",
  ],
  "boxes.key-points": [
    { headings: "Question\nFindings", max_words: "100" },
    "Key points have a Question and Findings, in 100 words",
  ],
  "boxes.research-in-context": [
    { heading: "Research in context" },
    "Add a box Research in context",
  ],
  "boxes.plain-language-summary": [
    { heading: "Plain summary", item_max_words: "20", item_max_chars: "90" },
    "A Plain summary has points of 20 words and 90 characters",
  ],
  "graphical_abstract.required": [{ value: "no" }, "A graphical abstract is welcome"],
  ...limits("graphical_abstract", [
    ...["width_px", "height_px", "min_width_px", "min_height_px", "min_dpi", "max_file_mb"],
    ...["max_words", "max_labels", "alt_text_max_chars", "min_text_pt"],
  ]),
  "graphical_abstract.aspect_ratio": [{ value: "16:9" }, "It is drawn at 16:9 throughout"],
  "graphical_abstract.formats": [{ value: "tiff\npng" }, "Draw it as TIFF or PNG"],
  "figures.formats": [{ value: "tiff\neps" }, "Figures are TIFF or EPS"],
  "figures.min_dpi": [
    { halftone: "300", combination: "500", line_art: "1000" },
    "Use 300 dpi, 500 dpi or 1000 dpi",
  ],
  ...limits("figures", [
    ...["max_dpi", "max_height_mm", "max_file_mb", "min_text_pt", "min_line_pt", "legend_words"],
    ...["alt_text_max_chars"],
  ]),
  "figures.widths_mm": [{ value: "85\n180" }, "Widths are 85 mm or 180 mm"],
  "figures.alt_text": [{ value: "required" }, "An alternative text is required"],
  "figures.print": [{ value: "greyscale" }, "They are printed in greyscale"],
  "figures.applies_from": [{ value: "acceptance" }, "This holds from acceptance on"],
} as Record<RuleName, [Typed, string]>;

/** Rules that are one number each. */
function limits(block: string, names: readonly string[]): Record<string, [Typed, string]> {
  return Object.fromEntries(
    names.map((name, at) => [
      `${block}.${name}`,
      [{ value: String(at + 2) }, `For ${block} the ${name.replaceAll("_", " ")} is ${at + 2}`],
    ]),
  );
}

let engine: PinnedEngine;
let capabilities: Capabilities;
let rules: RulesOf;
let leave: () => void = () => {};

beforeAll(async () => {
  engine = startPinnedEngine();
  capabilities = (await engine.client.capabilities()) as Capabilities;
  mkdirSync(kept);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: kept },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  writeFileSync(join(kept, "authors.yaml"), AUTHORS);
  const settings = join(kept, "paper.yaml");
  const named = readFileSync(settings, "utf8").replace(/^#? ?target_journal:.*$/m, "");
  writeFileSync(settings, `${named}\ntarget_journal: a-journal\n`);
  mkdirSync(join(kept, SOURCE, ".."), { recursive: true });
  const words = Object.values(FILLED).map(([, quote]) => `${quote}.`);
  const page = `For authors\n\n${words.join("\n\n")}\n`;
  writeFileSync(join(kept, SOURCE), page);
  writeFileSync(
    join(kept, PROFILE),
    `schema: manuscript-guard/journal/1
name: A Journal of Invented Papers
publisher: Nobody
article_type: Original research
source_url: https://journal.invalid/instructions
retrieved_on: 2026-12-30
page_sha256: ${createHash("sha256").update(page).digest("hex")}
limits:
  abstract_words: 2
quotes:
  limits.abstract_words: For limits the abstract words is 2.
`,
  );
});
beforeEach(async () => {
  leave();
  rmSync(paper, { recursive: true, force: true });
  cpSync(kept, paper, { recursive: true });
  rules = new RulesOf(new Turns(engine.client), paper, providersWith().providers);
  leave = rules.enter(project());
  await read();
});
afterAll(async () => {
  leave();
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

/** Waits until the rules were read. */
async function read(): Promise<void> {
  while (rules.state.isOld) await settled();
  if (rules.state.failed) throw new Error(JSON.stringify(rules.state.failed));
}
const of = (name: string) => rules.state.told?.rules.find(({ rule }) => rule === name);
/** Has this said, and fails where it was not written. */
async function said(name: Of, act: "confirm" | "none" | "open", isFilledIn = false) {
  await rules.say(name, act, isFilledIn);
  expect(rules.state.last).toEqual({ of: name, act, kind: "written" });
}

test("the engine says the rules, and can be told", () => {
  expect(canSay(capabilities)).toBe(true);
  expect(rules.state.told).toMatchObject({
    ...{ target: "a-journal", error: null },
    profile: { name: "A Journal of Invented Papers", articleType: "Original research" },
    pages: [{ path: SOURCE, kind: "instructions", isAsRecorded: true }],
  });
  expect(standingOf(rules.state)).toMatchObject({ kind: "left", unconfirmed: 1, confirmed: 0 });
});

test("the app knows each rule the engine asks about, in its order, and no other", () => {
  const asked = rules.state.told?.rules.filter(({ state }) => state !== null);
  expect(asked?.map(({ rule }) => rule)).toEqual(Object.keys(RULES));
});

test("what is filled in of each rule is what the engine takes", { timeout: 300_000 }, async () => {
  const names = Object.keys(RULES) as RuleName[];
  // The engine does one thing at a time in a paper, and works in several papers at once.
  const papers = [1, 2, 3, 4].map((one) => join(home, `of each ${one}`));
  const refused = await Promise.all(
    papers.map(async (folder, at) => {
      cpSync(kept, folder, { recursive: true });
      const wrong: unknown[] = [];
      for (const name of names.filter((_, place) => place % papers.length === at)) {
        const [typed, quote] = FILLED[name];
        const values = {
          confirm: name,
          as_: "Ada Example",
          value: valuesOf(name, null, typed),
          quote,
        };
        const { ended } = engine.client.run(
          { command: JOURNAL, values: { ...values, json: true }, folder },
          () => {},
        );
        const told = journalOf(await ended);
        const rule = told?.rules.find((one) => one.rule === name);
        const isIn = told?.error === null && rule?.state === "confirmed" && rule.times === 1;
        // What is there then is what the fields show, so that nothing is given where nothing changed.
        const again = isIn && valuesOf(name, rule.value, name.startsWith("required") ? {} : typed);
        if (!isIn || (again && again.length > 0)) wrong.push([name, told?.error, rule, again]);
      }
      return wrong;
    }),
  );
  expect(refused.flat()).toEqual([]);
});

describe("a person's word", () => {
  test("is written of the rule as it is, in their name", async () => {
    rules.named("Ada Example");
    await said("limits.abstract_words", "confirm");
    expect(of("limits.abstract_words")?.person).toMatchObject({
      ...{ by: "Ada Example", says: "confirmed", stands: true },
    });
    // It is asked about again.
    await said("limits.abstract_words", "open");
    expect(of("limits.abstract_words")).toMatchObject({ state: "open", value: null, person: null });
  });

  test("is not written in a model's name", async () => {
    const before = readFileSync(join(paper, PROFILE), "utf8");
    rules.named("Claude Opus");
    await rules.say("limits.abstract_words", "confirm", false);
    expect(rules.state.last).toMatchObject({ kind: "refused", code: "person" });
    expect(readFileSync(join(paper, PROFILE), "utf8")).toBe(before);
  });

  test("is not written of what somebody changed since it was shown", async () => {
    rules.named("Ada Example");
    const file = join(paper, PROFILE);
    const changed = readFileSync(file, "utf8").replace(
      "abstract_words: 2\n",
      "abstract_words: 250\n",
    );
    writeFileSync(file, changed);
    await rules.say("limits.abstract_words", "none", false);
    expect(rules.state.last).toMatchObject({ kind: "changed" });
    expect(readFileSync(file, "utf8")).toBe(changed);
    expect(of("limits.abstract_words")?.value).toBe(250);
  });

  test("that the pages have none takes the rule out, and a rule can be given after it", async () => {
    rules.named("Ada Example");
    await said("limits.abstract_words", "none");
    expect(of("limits.abstract_words")).toMatchObject({
      ...{ state: "none", value: null, person: { says: "none", by: "Ada Example", of: null } },
    });
    const [typed, quote] = FILLED["limits.abstract_words"];
    rules.fill("limits.abstract_words", { act: "confirm", typed, quote });
    await said("limits.abstract_words", "confirm", true);
    expect(of("limits.abstract_words")?.state).toBe("confirmed");
  });

  test("is of a whole part, which is asked about again as a whole, and can be given a rule", async () => {
    rules.named("Ada Example");
    for (const part of ["boxes", "graphical_abstract", "figures"] as const) {
      await said(part, "none");
      const all = rules.state.told?.rules.filter(({ rule }) => rule.startsWith(`${part}.`)) ?? [];
      expect(all.every(({ state, person }) => state === "none" && person?.of === part)).toBe(true);
    }
    const [typed, quote] = FILLED["figures.formats"];
    rules.fill("figures.formats", { typed, quote });
    await rules.say("figures.formats", "confirm", true);
    expect(rules.state.last).toMatchObject({ kind: "written" });
    await said("boxes", "open");
    expect(of("boxes.highlights")).toMatchObject({ state: "open", person: null });
  });
});
