// What the app takes for granted of a model that proposes a journal's rules: that the engine says what it
// would send without sending it, that on a yes it sends that once, with the key of that run and nothing of
// the paper, and that a person can take, change or leave what comes back.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { BY_HAND, RulesOf } from "../../src/journal/journal.ts";
import { typedOf } from "../../src/journal/rules.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { project, settled } from "../support/ai-use.ts";
import { journalRules, PROFILE, SAVED } from "../support/journal-paper.ts";
import { PAGES_SENDING } from "../support/journal-proposals.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab, VARIABLE } from "../support/lab.ts";

const KEY = "invented-key-of-nobody";
const MODEL = "lab/a-model";
/** A word of the paper that no page, instruction or provider has. */
const OF_THE_PAPER = "zygomorphite";
const HIGHLIGHTS = "Give highlights of at most five bullet points.";
const LETTER = "Enclose a letter of no more than one page to the editor.";
const TABLES = {
  ...{ rule: "limits.tables", values: ["4"] },
  quote: "Include no more than four tables.",
};

let engine: PinnedEngine;
let lab: Lab;
let rules: RulesOf;
let leave: () => void = () => {};

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
  lab.settings("target_journal: a-journal");
  const settings = join(lab.folder, "paper.yaml");
  writeFileSync(settings, readFileSync(settings, "utf8").replace("A paper", OF_THE_PAPER));
  lab.write(`We counted ${OF_THE_PAPER}.`);
  lab.write("More of it.", `${OF_THE_PAPER}.md`);
  writeFileSync(
    join(lab.folder, "authors.yaml"),
    `schema: manuscript-guard/authors/1
affiliations:
- {id: uni, text: "A place", country: Japan}
authors:
- {given: Ada, family: ${OF_THE_PAPER}, affiliations: [uni], corresponding: false, equal_contribution: false}
`,
  );
  journalRules(lab.folder, {
    page: `\n${HIGHLIGHTS}\n\n${LETTER}\n`,
    rules: 'boxes:\n- {id: highlights, heading: "^highlights$", items_min: 3}\n',
  });
  const keys = new StandInKeys();
  await keys.keep({ variable: VARIABLE, address: lab.address }, KEY);
  // The key is added to a run here, as the shell adds it.
  const run: PinnedEngine["client"]["run"] = (job, on) => {
    const given = job.keys?.map((one) => ({ ...one, key: KEY }));
    return engine.client.run({ ...job, ...(given && { keys: given }) }, on);
  };
  rules = new RulesOf(new Turns({ run }), lab.folder, new Providers({ run }, keys));
  leave = rules.enter(project());
  while (rules.state.isOld) await settled();
  const { told, failed } = rules.state;
  if (told?.profile?.articleType !== "Original research") {
    throw new Error(JSON.stringify(failed ?? told));
  }
  rules.named("Ada Example");
  rules.asking.choose(MODEL);
});
afterEach(() => {
  leave();
  lab.close();
});

const phase = () => rules.asking.state.phase;
const of = (name: string) => rules.state.told?.rules.find(({ rule }) => rule === name);
const answers = (...entries: object[]) =>
  lab.replies.push({ role: "assistant", content: JSON.stringify({ rules: entries }) });
/** The model is asked, on the person's yes, and answers this. */
async function proposed(...entries: object[]): Promise<void> {
  answers(...entries);
  await rules.asking.look();
  await rules.asking.send();
  expect(phase()).toEqual({ kind: "kept" });
}

test("the engine says all that the page shows, and sends nothing", async () => {
  await rules.asking.look();
  const shown = phase();
  if (shown.kind !== "shown") throw new Error(JSON.stringify(shown));
  for (const [part, value] of Object.entries(PAGES_SENDING)) {
    expect(shown.sending, part).toHaveProperty(part);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      for (const inner of Object.keys(value)) {
        expect(shown.sending, part).toHaveProperty([part, inner]);
      }
    }
  }
  expect(shown.sending).toMatchObject({
    ...{ journal: "a-journal", article_type: "Original research", model: MODEL },
    ...{ pages: [{ path: SAVED }], stops: [], on_file: null },
    to: { builtin: false, goes: "this-machine", key: { variable: VARIABLE }, terms: null },
  });
  expect(lab.calls).toEqual([]);
});

test("on a yes the model has the page and nothing of the paper, once", async () => {
  const unsaid = { rule: "limits.figures", values: ["6"], quote: "no more than four tables" };
  await proposed(TABLES, unsaid);
  expect(lab.calls).toHaveLength(1);
  expect(lab.calls[0]?.key).toBe(`Bearer ${KEY}`);
  expect(lab.calls[0]?.asked).toContain("Include no more than four tables.");
  expect(lab.calls[0]?.asked).toContain("Original research");
  expect(lab.calls[0]?.asked).not.toContain(OF_THE_PAPER);
  expect(of("limits.tables")).toMatchObject({
    ...{ state: "proposed", value: null },
    proposals: [{ value: 4, quote: TABLES.quote, times: 1, leftOut: [] }],
  });
  expect(rules.state.told?.readings).toMatchObject([
    {
      ...{ reader: MODEL, articleType: "Original research", isOld: false, proposals: 1 },
      refused: [{ says: expect.stringContaining("number"), times: 1 }],
    },
  ]);
  // The same is not sent again.
  await rules.asking.look();
  expect(phase()).toMatchObject({
    sending: { on_file: rules.state.told?.readings[0]?.path, fingerprint: null },
  });
  await rules.asking.send();
  expect(lab.calls).toHaveLength(1);
});

test("a person takes what is proposed as it stands, and what no check reads too", async () => {
  const letter = { rule: "manual", values: ["a letter of one page at the most"], quote: LETTER };
  await proposed(TABLES, letter);
  const [table] = of("limits.tables")?.proposals ?? [];
  const [byHand] = rules.state.told?.proposedByHand ?? [];
  if (!table || !byHand) throw new Error("nothing is proposed");
  await rules.take("limits.tables", table);
  expect(rules.state.last).toMatchObject({ kind: "written" });
  expect(of("limits.tables")).toMatchObject({
    ...{ state: "confirmed", value: 4, quote: TABLES.quote, proposals: [] },
    person: { by: "Ada Example" },
  });
  await rules.take(BY_HAND, byHand);
  expect(rules.state.last).toMatchObject({ kind: "written" });
  expect(rules.state.told).toMatchObject({
    ...{ byHand: [{ rule: "a letter of one page at the most", quote: LETTER }] },
    proposedByHand: [],
  });
});

test("a box says what a yes takes out of it, and can be changed first", async () => {
  await proposed({ rule: "boxes.highlights", values: ["items_max=5"], quote: HIGHLIGHTS });
  const [one] = of("boxes.highlights")?.proposals ?? [];
  if (!one) throw new Error("nothing is proposed");
  expect(one.leftOut).toEqual(["items_min=3"]);
  rules.fill("boxes.highlights", {
    ...{ act: "confirm", typed: typedOf("boxes.highlights", one.value), quote: one.quote },
  });
  await rules.say("boxes.highlights", "confirm", true);
  expect(rules.state.last).toMatchObject({ kind: "written" });
  expect(of("boxes.highlights")).toMatchObject({ state: "confirmed", quote: HIGHLIGHTS });
  expect(of("boxes.highlights")?.value).toMatchObject({ items_max: 5 });
  expect(of("boxes.highlights")?.value).not.toHaveProperty("items_min");
});

test("nothing is sent where the page changed between the showing and the yes", async () => {
  await rules.asking.look();
  const page = join(lab.folder, SAVED);
  writeFileSync(page, `${readFileSync(page, "utf8")}\nOne more line.\n`);
  await rules.asking.send();
  expect(phase()).toMatchObject({ kind: "unkept", isSent: false });
  expect(lab.calls).toEqual([]);
});

test("an answer that is no list of rules was asked for, and the page says so", async () => {
  lab.replies.push({ role: "assistant", content: "I would rather not." });
  const before = readFileSync(join(lab.folder, PROFILE), "utf8");
  await rules.asking.look();
  await rules.asking.send();
  expect(phase()).toMatchObject({ kind: "unkept", isSent: true });
  expect(lab.calls).toHaveLength(1);
  expect(rules.state.told?.readings).toEqual([]);
  expect(readFileSync(join(lab.folder, PROFILE), "utf8")).toBe(before);
});

test("a type of article that is on no page is asked about by nobody", async () => {
  rules.asking.type("Brief communication");
  await rules.asking.look();
  expect(phase()).toMatchObject({
    ...{ kind: "unshown", said: expect.stringContaining("Brief communication") },
  });
});

test("it is stopped while the model is thinking, and the rules are as they were", async () => {
  lab.replies.push(null);
  await rules.asking.look();
  const ended = rules.asking.send();
  while (lab.calls.length === 0) await new Promise((later) => setTimeout(later, 50));
  rules.asking.stop();
  await ended;
  expect(phase()).toMatchObject({ kind: "not", outcome: { kind: "stopped" } });
  expect(rules.state.told?.readings).toEqual([]);
});
