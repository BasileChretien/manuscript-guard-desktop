// The least that a paper needs for the engine to have nothing against sending it: an invented one, with
// one author, one number and one reading. Its results are written by the engine's own emitter, and its
// reading is recorded and sealed by the engine.

import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startPython } from "../../scripts/pinned-engine.ts";

/** A sentence of it that a test changes. */
export const SENTENCE = "They are not old.";

const FILES = {
  "paper.yaml": `schema: manuscript-guard/paper/1
title: An invented paper
stage: drafting
study_type: other
review: {rounds_required: 1}
`,
  "authors.yaml": `schema: manuscript-guard/authors/1
affiliations:
  - {id: a1, text: "An invented department, Nowhere", country: Japan}
authors:
  - given: Ada
    family: Example
    affiliations: [a1]
    corresponding: true
    equal_contribution: false
    email: ada@invalid.example
    credit: [Conceptualization]
    competing_interests: None declared.
    funding: ["None"]
ai_use: {declared_by: Ada Example, declared_on: 2026-12-31, uses: []}
`,
  "design/plan.md": `# Analysis plan

## Research question

What is the mean age?

## Design

One look at invented people.

## Population and data source

Nobody.

## Outcome

Age.

## Analysis

The mean.

## Sample size

All of them.

## Deviations from the plan

None.
`,
  "manuscript/main.md": `# Abstract

We counted people who do not exist.

# Introduction

Nobody had counted them.

# Methods

We took the mean of their ages.

# Results

The mean age was {{results.age.mean}} years.

# Discussion

${SENTENCE}

# Data availability

The data are invented, and are in the project.

# Ethics

No person took part, so no approval was needed.

# Funding

There was none.

# Competing interests

None declared.

# Author contributions

Conceptualization: AE.
`,
  "literature/references.bib": "",
  "analysis/01_main.py": `from manuscript_guard.emit import Emitter

em = Emitter(__file__)
with em.step("mean"):
    mean = 63.42
em.value("age.mean", mean, digits=1, unit="years")
em.write()
`,
};

const READER = "statistics";

/** Makes such a paper in this folder. With `toAssent` it has a second author, and a journal with a rule
 * that no check reads, which its corresponding author has to sign. */
export async function readyPaper(folder: string, more: { toAssent?: true } = {}): Promise<void> {
  for (const [name, text] of Object.entries(FILES)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
  if (more.toAssent) addAssents(folder);
  await python([join(folder, "analysis", "01_main.py")]);
  // Somebody read it as it is now, and found nothing.
  const reading = ["--by", "Bo Sample", "--remit", "The numbers.", "--verdict", "pass"];
  const engine = ["-m", "manuscript_guard", "review"];
  await python([...engine, "--record", READER, ...reading, "--summary", "It holds.", folder]);
  await python([...engine, "--seal", READER, folder]);
}

async function python(args: string[]): Promise<void> {
  const child = startPython(args);
  let said = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (part) => {
      said += String(part);
    });
  }
  const [status] = await once(child, "exit");
  if (status !== 0) throw new Error(`${args.join(" ")} ended with ${status}: ${said}`);
}

const SECOND_AUTHOR = `  - given: Blaise
    family: Sample
    affiliations: [a1]
    corresponding: false
    equal_contribution: false
    email: blaise@invalid.example
    credit: [Investigation]
    competing_interests: None declared.
    funding: ["None"]
`;
const JOURNAL = `schema: manuscript-guard/journal/1
name: An invented journal
source_url: https://invalid.example/authors
retrieved_on: 2027-01-01
manual:
  - {rule: the letter, quote: The letter must say why it fits this journal.}
`;

function addAssents(folder: string): void {
  const before = (file: string, mark: string, more: string) => {
    const path = join(folder, file);
    writeFileSync(path, readFileSync(path, "utf8").replace(mark, `${more}${mark}`));
  };
  before("authors.yaml", "ai_use:", SECOND_AUTHOR);
  before("paper.yaml", "study_type:", "target_journal: demo-journal\n");
  before("manuscript/main.md", "Conceptualization: AE.", "Investigation: BS. ");
  mkdirSync(join(folder, "profiles", "journals"), { recursive: true });
  writeFileSync(join(folder, "profiles", "journals", "demo-journal.yaml"), JOURNAL);
}
