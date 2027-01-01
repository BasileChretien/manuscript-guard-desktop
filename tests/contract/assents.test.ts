// Approvals and sign-offs, against the pinned engine: what the page reads is what the engine says, a yes
// is written for what was shown and for nothing else, and only who may sign can.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { askedOf as effectsOf } from "../../src/commands/effects.ts";
import type { Capabilities, Command } from "../../src/engine/capabilities.ts";
import {
  APPROVAL,
  type Asked,
  Assents,
  type AssentsOf,
  askedOf,
  canSay,
  standingOf,
} from "../../src/send/assents.ts";
import { NOBODY, NONE_TO_SIGN, RULE } from "../support/assents.ts";
import { readyPaper, SENTENCE } from "../support/ready-paper.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文 3-")));
const text = join(root, "manuscript", "main.md");
/** What names each to the engine: their name, where that is one author's alone. */
const ADA = "Ada Example";
const BLAISE = "Blaise Sample";
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, Schema> };

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  $defs: Record<string, { required: string[] }>;
}

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as unknown as typeof document;
  await readyPaper(root, { toAssent: true });
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});
afterEach(() => {
  for (const one of ["approvals", "signatures"])
    rmSync(join(root, one), { recursive: true, force: true });
});

function change(file: string, from: string, to: string) {
  const path = join(root, file);
  const before = readFileSync(path, "utf8");
  expect(before).toContain(from);
  writeFileSync(path, before.replace(from, to));
}

/** Every file of the project, with what is in it. */
const files = () =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((one) => statSync(join(root, one)).isFile())
    .toSorted()
    .map((one) => [
      one,
      createHash("sha256")
        .update(readFileSync(join(root, one)))
        .digest("hex"),
    ]);

/** What the page of this paper reads. */
async function read(): Promise<AssentsOf> {
  const run = engine.client.run.bind(engine.client);
  const assents = new Assents({ run, look: run, own: run }).of(root);
  await assents.look();
  const { approvals, signOffs } = assents.state;
  expect([approvals.failed, signOffs.failed]).toEqual([null, null]);
  return assents;
}

/** What this person's press gives, of what the page shows now. */
function pressed(assents: AssentsOf, of: string, as: string, note = ""): Asked {
  assents.fill(of, { as, note });
  const asked = askedOf(assents.state, of);
  if (!asked) throw new Error(`the page does not offer ${of} to ${as}`);
  return asked;
}
const ruleIn = (assents: AssentsOf) => assents.state.signOffs.told?.sign_offs[0];
const states = (assents: AssentsOf) =>
  assents.state.approvals.told?.authors.map(({ name, state }) => [name, state]);

test("what the page reads by name is what the engine says", () => {
  expect(canSay(document)).toBe(true);
  const { "approve.schema.json": approve, "sign.schema.json": sign } = document.output_schemas;
  const fieldsOf = (one: object | undefined) => Object.keys(one ?? {}).toSorted();
  const ofEvery = ["schema", "tool_version", "project"];
  expect([...fieldsOf(NOBODY), ...ofEvery].toSorted()).toEqual(approve?.required.toSorted());
  expect(fieldsOf(NOBODY.authors[0])).toEqual(approve?.$defs.author?.required.toSorted());
  expect(fieldsOf(NOBODY.documents[0])).toEqual(approve?.$defs.document?.required.toSorted());
  expect([...fieldsOf(NONE_TO_SIGN), ...ofEvery].toSorted()).toEqual(sign?.required.toSorted());
  // Its role goes by its words, which `role_says` has.
  expect([...fieldsOf(RULE), "role"].toSorted()).toEqual(sign?.$defs.sign_off?.required.toSorted());
});

test("to ask is no act, and to give is one that sends nothing", () => {
  for (const name of ["approve", "sign"]) {
    const command = document.commands.find((one) => one.name === name) as Command;
    expect(effectsOf(command, { json: true })).toBeNull();
    const given = effectsOf(command, { as_: ADA, agreed: "a", finding: RULE.id });
    expect(given?.effects.map(({ kind }) => kind)).toEqual(["act"]);
  }
});

test("asking writes nothing, and says who has not approved and what is to be signed", async () => {
  const before = files();
  const assents = await read();
  expect(files()).toEqual(before);
  expect(states(assents)).toEqual([
    ["Ada Example", "none"],
    ["Blaise Sample", "none"],
  ]);
  expect(ruleIn(assents)).toMatchObject({
    ...{ id: RULE.id, state: "none", who: [{ name: "Ada Example", as: ADA }] },
    quotes: [{ of: "the letter", quote: "The letter must say why it fits this journal." }],
  });
  expect(standingOf(assents.state)).toEqual({
    ...{ kind: "left", authors: 2, approved: 0, toSign: 1, signed: 0 },
  });
});

test("an approval is of what was shown: not after a change, and it lapses with the next", async () => {
  const assents = await read();
  const asked = pressed(assents, APPROVAL, ADA, "as read");
  // The text is changed between the page and the button.
  change("manuscript/main.md", SENTENCE, "They are not very old.");
  const before = files();
  await assents.give(asked);
  expect(files()).toEqual(before);
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "changed" });
  expect(states(assents)?.[0]).toEqual(["Ada Example", "none"]);

  // Not changed, it is written, and in no other name.
  await assents.give(pressed(assents, APPROVAL, ADA, "as read"));
  expect(assents.state.last).toMatchObject({ kind: "given", name: "Ada Example" });
  expect(states(assents)).toEqual([
    ["Ada Example", "approved"],
    ["Blaise Sample", "none"],
  ]);
  const [ada] = assents.state.approvals.told?.authors ?? [];
  expect(ada?.note).toBe("as read");
  expect(existsSync(join(root, ada?.file ?? ""))).toBe(true);

  writeFileSync(text, readFileSync(text, "utf8").replace("They are not very old.", SENTENCE));
  await assents.look();
  expect(states(assents)?.[0]).toEqual(["Ada Example", "earlier"]);
});

test("only who may can sign, and what they sign is what was shown", async () => {
  const assents = await read();
  // The page does not offer it to another author, so this is a call that it cannot make.
  assents.fill(RULE.id, { as: BLAISE, note: "" });
  expect(askedOf(assents.state, RULE.id)).toBeNull();
  const asked = pressed(assents, RULE.id, ADA, "It does.");
  const before = files();
  await assents.give({ ...asked, values: { ...asked.values, as_: BLAISE } });
  expect(files()).toEqual(before);
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "engine" });

  // A rule more, and the signature would be of something else.
  const profile = "profiles/journals/demo-journal.yaml";
  change(profile, "manual:\n", "manual:\n  - {rule: the title, quote: The title must be short.}\n");
  await assents.give(asked);
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "changed" });
  change(profile, "  - {rule: the title, quote: The title must be short.}\n", "");
  await assents.look();

  await assents.give(pressed(assents, RULE.id, ADA, "It does."));
  expect(assents.state.last).toMatchObject({ kind: "given", name: "Ada Example" });
  expect(ruleIn(assents)).toMatchObject({
    ...{ state: "signed", signed: { person: "Ada Example", note: "It does." } },
  });
  expect(standingOf(assents.state)).toMatchObject({ kind: "left", signed: 1 });
  rmSync(join(root, ruleIn(assents)?.file ?? ""));
});

test("two authors with one address each have a file of their own, and both can approve", async () => {
  change("authors.yaml", "blaise@invalid.example", "ada@invalid.example");
  const assents = await read();
  for (const { as, name } of assents.state.approvals.told?.authors ?? []) {
    await assents.give(pressed(assents, APPROVAL, as ?? "", "as read"));
    expect(assents.state.last).toMatchObject({ kind: "given", name });
  }
  expect(states(assents)).toEqual([
    ["Ada Example", "approved"],
    ["Blaise Sample", "approved"],
  ]);
  const files = assents.state.approvals.told?.authors.map(({ file }) => file) ?? [];
  expect(new Set(files).size).toBe(2);
  for (const file of files) rmSync(join(root, file));
  change(
    "authors.yaml",
    "email: ada@invalid.example\n    credit: [Investigation]",
    "email: blaise@invalid.example\n    credit: [Investigation]",
  );
});

test("a supplement that the paper no longer has is not one that an approval waits for", async () => {
  const folder = join(root, "manuscript", "supplementary");
  mkdirSync(folder);
  writeFileSync(join(folder, "methods.md"), "# Supplementary methods\n\nNothing more was done.\n");
  await build();
  const assents = await read();
  const versions = () => assents.state.approvals.told?.documents.map((one) => Object.values(one));
  expect(versions()).toEqual([
    ["build/manuscript.docx", "current"],
    ["build/supplementary.docx", "current"],
  ]);
  rmSync(folder, { recursive: true });
  await build();
  await assents.look();
  // It is still there, and the engine no longer lists it.
  expect(existsSync(join(root, "build", "supplementary.docx"))).toBe(true);
  expect(versions()).toEqual([["build/manuscript.docx", "current"]]);
});

/** Builds the paper with nothing fetched. */
async function build() {
  const values = { json: true, offline: true, skip_checks: true };
  const { ended } = engine.client.run({ command: "build", values, folder: root }, () => {});
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
}
