// The page where the reviewers are answered, against the pinned engine: it reads what `respond --json`
// says of a round that was opened, answered and spoiled, and reading it writes nothing.

import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { fieldsOf } from "../../src/commands/form.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import { COMMAND, Rounds } from "../../src/respond/rounds.ts";
import { KINDS, STATES } from "../../src/respond/told.ts";
import { noLetters } from "../support/letters.ts";
import { claim, point, round, said } from "../support/respond.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 1-")));
const NOTE = join(root, "revision/round-1.yaml");
const MAIN = join(root, "manuscript/main.md");
const TEXT = "# Methods\n\nA case was an adult seen in the clinic.\n\n# Results\n\nWe counted.\n";
let engine: PinnedEngine;
let command: Command;

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  properties: Record<string, { enum?: string[]; const?: string }>;
  $defs: Record<string, Pick<Schema, "required" | "properties">>;
}
let schema: Schema;

const run = async (name: string, values: object) => {
  const job = { command: name, values: { ...values }, folder: root };
  const outcome = await engine.client.run(job, () => {}).ended;
  expect(outcome).toMatchObject({ kind: "done" });
};

beforeAll(async () => {
  engine = startPinnedEngine();
  const document = (await engine.client.capabilities()) as Capabilities & {
    output_schemas: Record<string, unknown>;
  };
  schema = document.output_schemas["respond.schema.json"] as Schema;
  command = document.commands.find((one) => one.name === COMMAND) as Command;
  await run("init", { title: "An invented paper" });
  writeFileSync(MAIN, TEXT);
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** The rounds, as the page reads them. */
async function read() {
  const rounds = new Rounds(new Turns(engine.client), noLetters());
  rounds.enter(root);
  await expect.poll(() => rounds.state.doing, { timeout: 100_000 }).toBe(false);
  const { told, failed } = rounds.state;
  if (!told) throw new Error(`they cannot be read: ${JSON.stringify(failed)}`);
  return told;
}

/** All the files of the project, with what is in each. */
const files = () =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name))
    .map((path) => [path, readFileSync(path, "base64")]);

test("what the page gives by name is there", () => {
  const { required } = command.arguments;
  expect(required ?? []).toEqual([]);
  const kinds = fieldsOf(command).map(({ name, kind }) => [name, kind]);
  expect(kinds).toEqual(
    expect.arrayContaining([
      ["json", "switch"],
      ["open", "switch"],
      // Its words name this one.
      ["sent", "list"],
    ]),
  );
});

test("the page knows each state and each kind of change, and its tests give what the engine gives", () => {
  const { point: point_, claim: claim_, round: round_ } = schema.$defs;
  expect([...(point_?.properties.state?.enum ?? [])].sort()).toEqual([...STATES].sort());
  expect([...(claim_?.properties.kind?.enum ?? [])].sort()).toEqual([...KINDS].sort());
  expect(schema.properties.schema?.const).toBe(said().schema);
  const names = (one: object) => Object.keys(one).sort();
  expect(names(said())).toEqual([...schema.required].sort());
  expect(names(round())).toEqual([...(round_?.required ?? [])].sort());
  expect(names(point("1"))).toEqual([...(point_?.required ?? [])].sort());
  expect(names(claim())).toEqual([...(claim_?.required ?? [])].sort());
});

test("a round is read from when there is none until it is spoiled, and reading writes nothing", async () => {
  expect(await read()).toEqual({ isComplete: false, rounds: [] });

  await run(COMMAND, { open: true });
  const [opened] = (await read()).rounds;
  expect(opened).toMatchObject({
    ...{ round: 1, file: "revision/round-1.yaml", readable: true, findings: [] },
    received: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    sent: { folder: "revision/round-1/submitted", isKept: true },
    reviewers: [{ id: "reviewer-1", points: [{ id: "1.1", state: "unanswered", answer: "" }] }],
  });

  writeFileSync(MAIN, TEXT.replace("We counted.", "We counted each case twice."));
  const head = readFileSync(NOTE, "utf-8").split("reviewers:\n")[0];
  const new_ = '{kind: text, quote: "We counted each case twice.", section: Results}';
  const not = '{kind: text, quote: "A case was any adult.", section: Methods}';
  writeFileSync(
    NOTE,
    `${head}reviewers:
- id: reviewer-1
  points:
  - {id: "1", comment: "Say how. 数え方は?", response: "We now say it.", changed: [${new_}]}
  - {id: "2", comment: Define a case., response: We have., changed: [${not}, {kind: results, name: n}]}
  - {id: "2", comment: "And the ages?"}
- id: editor
  points:
  - {id: "1", comment: Add a country., response: We did not., rebutted: We have no data.}
`,
  );
  const before = files();
  const told = await read();
  expect(files()).toEqual(before);
  expect(told.isComplete).toBe(false);
  expect(told.rounds[0]?.reviewers).toMatchObject([
    {
      id: "reviewer-1",
      points: [
        {
          ...{ state: "answered", comment: "Say how. 数え方は?", findings: [] },
          claims: [{ kind: "text", section: "Results", name: null, findings: [] }],
        },
        {
          state: "refused",
          claims: [
            { findings: [{ code: "quoted-text-absent", context: "A case was any adult." }] },
            { kind: "results", name: "n", findings: [{ gate: "G13" }] },
          ],
        },
        { id: "2", state: "unanswered", findings: [{ code: "point-unanswered" }] },
      ],
    },
    { id: "editor", points: [{ state: "answered", why: "We have no data.", claims: [] }] },
  ]);

  writeFileSync(NOTE, "schema: manuscript-guard/revision/1\nround: 1\n");
  const [spoiled] = (await read()).rounds;
  expect(spoiled).toMatchObject({ readable: false, reviewers: [], received: null });
  expect(spoiled?.findings[0]).toMatchObject({ severity: "fail", code: "schema-violation" });
});
