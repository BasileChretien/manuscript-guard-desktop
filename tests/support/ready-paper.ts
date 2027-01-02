// The least that a paper needs for the engine to have nothing against sending it: an invented one, with
// one author, one number and one reading. Its results are written by the engine's own emitter, and its
// reading is recorded and sealed by the engine.

import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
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

/** Makes such a paper in this folder. */
export async function readyPaper(folder: string): Promise<void> {
  for (const [name, text] of Object.entries(FILES)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
  await python([join(folder, "analysis", "01_main.py")]);
  // Somebody read it as it is now, and found nothing.
  const reading = ["--by", "Bo Sample", "--remit", "The numbers.", "--verdict", "pass"];
  const engine = ["-m", "manuscript_guard", "review"];
  await python([...engine, "--record", READER, ...reading, "--summary", "It holds.", folder]);
  await python([...engine, "--seal", READER, folder]);
}

/** Runs the Python of the pinned engine with these. */
export async function python(args: string[]): Promise<void> {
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
