// The figures of a paper against the pinned engine: what the page is told of each, a person's reading filed
// on the page's own call, and nothing filed where the picture is another by then. The paper is invented.

import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { type Finished, finish } from "../../src/engine/figure-reading.ts";
import { Turns } from "../../src/project/turns.ts";
import {
  canLook,
  type FiguresOf,
  FiguresOfPapers,
  hiddenBy,
  standingOf,
} from "../../src/send/figures.ts";
import type { Figure } from "../../src/send/told-figures.ts";
import { figure, looked, told } from "../support/figures.ts";
import { StandInStore } from "../support/letters.ts";
import { PICTURED, pictured, REDRAWN } from "../support/pictured-paper.ts";

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-図 3-")));
const { FILE, ALT, RECORD } = PICTURED;
let engine: PinnedEngine;
let document: Capabilities & { output_schemas: Record<string, unknown> };
let figures: FiguresOf;
const store = new StandInStore();

beforeAll(async () => {
  engine = startPinnedEngine();
  document = (await engine.client.capabilities()) as typeof document;
  await pictured(root);
  const papers = new FiguresOfPapers(new Turns(engine.client), {
    text: (request, params) => engine.client.text(request, params),
    picture: async () => new ArrayBuffer(0),
    store,
  });
  figures = papers.of(root);
});
afterAll(async () => {
  await engine.stop();
  rmSync(root, { recursive: true, force: true });
});

/** The one figure of the paper, as the engine says it now. */
const now = (): Figure => {
  const [one, ...more] = figures.state.told?.figures ?? [];
  if (!one || more.length > 0) throw new Error(JSON.stringify(figures.state.failed));
  return one;
};
const asked = () => figures.state.told?.questions ?? [];
/** The person answers all of it. */
function answers(who: string, no: string | null = null) {
  const said = asked().map(({ id }) => [id, { ok: id !== no, note: `I saw ${id}. 見ました。` }]);
  figures.type(now(), {
    ...{ who, answers: Object.fromEntries(said) },
    verdict: no === null ? "pass" : "concerns",
  });
}

/** What this reads of a JSON Schema. */
interface Schema {
  required: string[];
  properties: Record<string, Schema>;
  items: Schema;
  $defs: Record<string, Schema>;
}

test("the engine has the command with what the page gives it", () => {
  expect(canLook(document)).toBe(true);
});

test("the tests of the page say what the engine's schema does", () => {
  const schema = document.output_schemas["figures.schema.json"] as Schema;
  const json = told(looked("ages"));
  expect(Object.keys(json).toSorted()).toEqual(schema.required.toSorted());
  expect(Object.keys(figure("ages")).toSorted()).toEqual(
    (schema.$defs.figure ?? schema.properties.figures?.items)?.required.toSorted(),
  );
  expect(Object.keys(looked("ages").reading ?? {}).toSorted()).toEqual(
    schema.$defs.reading?.required.toSorted(),
  );
});

test("a figure at which nobody has looked is said with its caption and its text for blind readers", async () => {
  await figures.look();
  expect(standingOf(figures.state)).toEqual({ kind: "left", count: 1, left: 1 });
  expect(now()).toMatchObject({
    ...{ file: FILE, state: "unread", reading: null, earlier: [], review_file: RECORD },
    ...{ legend: { text: PICTURED.CAPTION }, alt: ALT },
  });
  expect(asked()).toHaveLength(7);
  for (const { asks } of asked()) expect(asks.trim()).not.toBe("");
});

test("a reading is looked at without a file, and filed whole on the yes alone", async () => {
  answers("Ada Example");
  await figures.propose(FILE);
  expect(figures.state.last?.said).toEqual({
    ...{ kind: "given", value: { file: RECORD, earlier: null } },
  });
  expect(existsSync(join(root, RECORD))).toBe(false);
  await figures.give(FILE);
  expect(figures.state.filed).toEqual({ figure: FILE, file: RECORD, earlier: null });
  expect(standingOf(figures.state)).toEqual({ kind: "done", count: 1, left: 0 });
  expect(now().reading).toMatchObject({ by: "Ada Example", verdict: "pass", raised: [] });
  expect(readFileSync(join(root, RECORD), "utf8")).toContain("見ました");
  // Nothing of it is begun any longer.
  expect(figures.state.begun).toEqual([]);
});

test("one that is drawn again is asked again, and the reading stays beside it", async () => {
  writeFileSync(join(root, FILE), REDRAWN);
  await figures.look();
  expect(now()).toMatchObject({ state: "stale", reading: { by: "Ada Example" } });
  expect(standingOf(figures.state)).toEqual({ kind: "left", count: 1, left: 1 });
  const first = asked()[0]?.id ?? "";
  answers("Bo Sample", first);
  figures.type(now(), {
    found: [{ key: 1, severity: "fail", words: "The axis has no name.", where: "at the left" }],
  });
  await figures.propose(FILE);
  await figures.give(FILE);
  expect(now()).toMatchObject({
    state: "concerns",
    reading: {
      ...{ by: "Bo Sample", verdict: "concerns" },
      raised: [{ severity: "fail", message: "The axis has no name.", where: "at the left" }],
    },
    earlier: [{ reading: { by: "Ada Example" } }],
  });
  expect(now().reading?.checks.find(({ id }) => id === first)?.ok).toBe(false);
  expect(figures.state.filed?.earlier).toBe(now().earlier[0]?.file);
  expect(standingOf(figures.state)).toMatchObject({ kind: "left" });
});

test("nothing is filed of a picture that is another by the time of the yes", async () => {
  answers("Cy Case");
  await figures.propose(FILE);
  expect(figures.state.last?.said.kind).toBe("given");
  const before = readFileSync(join(root, RECORD), "utf8");
  writeFileSync(join(root, FILE), PICTURED.SVG);
  await figures.give(FILE);
  expect(figures.state.last?.said).toEqual({ kind: "changed" });
  expect(readFileSync(join(root, RECORD), "utf8")).toBe(before);
  expect(figures.state.begun).toMatchObject([{ again: "picture", who: "Cy Case" }]);
});

test("the engine itself refuses one of another picture, and one with a question left out", async () => {
  const text = engine.client.text.bind(engine.client);
  const given: Finished = {
    ...{ figure: FILE, content_sha256: "0".repeat(64), reader: "Cy Case", verdict: "pass" },
    checks: asked().map(({ id }) => ({ id, ok: true, note: "I saw it." })),
    findings: [],
  };
  const before = readFileSync(join(root, RECORD), "utf8");
  expect(await finish(text, root, given, false)).toMatchObject({ kind: "changed" });
  const short = {
    ...{ ...given, content_sha256: now().content_sha256 },
    checks: given.checks.slice(1),
  };
  const refused = await finish(text, root, short, false);
  expect(refused).toMatchObject({ kind: "refused" });
  // The page says that it was not filed, and then the engine's own words.
  expect(refused.kind === "refused" && refused.said).not.toMatch(/^figure\/finish/);
  expect(readFileSync(join(root, RECORD), "utf8")).toBe(before);
});

test("a picture outside the paper's folder is told from one of its name inside, and nothing is filed for it", async () => {
  const away = mkdtempSync(join(root, "..", "manuscript-guard-test-away-"));
  const main = join(root, "manuscript", "main.md");
  const before = readFileSync(main, "utf8");
  const takes = async (path: string) => {
    const image = `![Another.](${path})`;
    writeFileSync(main, before.replace("# Discussion", `${image}\n\n# Discussion`));
    await figures.look();
    const { told: all } = figures.state;
    const one = all?.figures.find(({ file }) => file === "away.svg");
    if (!all || !one) throw new Error(JSON.stringify(figures.state.failed));
    return { one, why: hiddenBy(all, one) };
  };
  const wholly = (one: Figure) => {
    const said = asked().map(({ id }) => [id, { ok: true, note: `I saw ${id}.` }]);
    figures.type(one, { who: "Cy Case", answers: Object.fromEntries(said), verdict: "pass" });
  };
  try {
    writeFileSync(join(away, "away.svg"), PICTURED.SVG);
    // What the page would draw, by the name that the engine gives.
    writeFileSync(join(root, "away.svg"), REDRAWN);
    const outside = await takes(`../${basename(away)}/away.svg`);
    expect(outside).toMatchObject({ one: { file: "away.svg", outside: true }, why: "outside" });
    wholly(outside.one);
    await figures.propose("away.svg");
    expect(figures.state.last).toBeNull();
    await figures.give("away.svg");
    const inside = await takes("away.svg");
    expect(inside).toMatchObject({ one: { file: "away.svg", outside: false }, why: null });
    expect(inside.one.content_sha256).not.toBe(outside.one.content_sha256);
    wholly(inside.one);
    await figures.propose("away.svg");
    expect(figures.state.last?.said).toMatchObject({ kind: "given" });
    for (const folder of [root, away]) {
      expect(readdirSync(folder).filter((name) => name.includes(".review."))).toEqual([]);
    }
  } finally {
    writeFileSync(main, before);
    rmSync(away, { recursive: true, force: true });
  }
});
