// What the app takes for granted of the list of a panel's models: that the engine says it, writes
// one line of the paper's settings and keeps the rest, and refuses what no panel could be read by.

import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { Models } from "../../src/panel/models.ts";
import { Lab } from "../support/lab.ts";

let engine: PinnedEngine;
let lab: Lab;
let models: Models;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
  models = new Models(engine.client, () => {});
});
afterEach(() => {
  expect(lab.calls).toEqual([]);
  lab.close();
});

const settings = () => readFileSync(join(lab.folder, "paper.yaml"), "utf-8");
const readers = () => {
  const { list } = models.state;
  if (list.kind !== "read") throw new Error(JSON.stringify(list));
  return list.paper.models;
};

test("the list is read with where each model runs, and the providers with the paper's own", async () => {
  await models.look(lab.folder);
  expect(readers()).toEqual([
    {
      reader: "lab/a-model",
      provider: "lab",
      model: "a-model",
      goes: "this-machine",
      where: expect.stringMatching(/^this machine/),
      terms: null,
    },
  ]);
  const { list } = models.state;
  const providers = list.kind === "read" ? list.paper.providers : [];
  expect(providers.find((one) => one.name === "lab")).toMatchObject({
    builtin: false,
    base_url: lab.address,
    terms: null,
  });
  expect(providers.find((one) => one.name === "ollama")).toMatchObject({ builtin: true });
});

test("where Ollama has not said it, a model is not said to run here, and the reason is given", async () => {
  await models.look(lab.folder);
  await models.add("ollama/b:8b");
  await models.add("ollama/b:cloud");
  const [, untold, cloud] = readers();
  const { list } = models.state;
  const ollama =
    list.kind === "read" ? list.paper.providers.find((one) => one.name === "ollama") : undefined;
  expect(ollama?.terms_passed_on?.who).toEqual(expect.any(String));
  expect(untold).toMatchObject({ goes: "not-known", terms: ollama?.terms_passed_on });
  expect(untold?.where).toMatch(/not known whether it stays.*Ollama was not asked/);
  expect(cloud).toMatchObject({ goes: "passed-on", terms: ollama?.terms_passed_on });
  expect(cloud?.where).toMatch(/leaves this machine/);
});

/** Every line of the settings but the one the list is on. */
const others = (text: string) => text.split("\n").filter((one) => !one.startsWith("  models:"));

test("a model is added, and every other line of the settings is kept", async () => {
  lab.settings("# What the authors wrote for themselves.");
  const before = settings();
  await models.look(lab.folder);
  expect(await models.add("ollama/b:cloud")).toBe(true);
  expect(readers().map((one) => [one.reader, one.goes])).toEqual([
    ["lab/a-model", "this-machine"],
    ["ollama/b:cloud", "passed-on"],
  ]);
  expect(others(settings())).toEqual(others(before));
});

test("the last model is taken off, and every other line of the settings is kept", async () => {
  lab.settings("# What the authors wrote for themselves.");
  const before = settings();
  await models.look(lab.folder);
  await models.remove("lab/a-model");
  expect(readers()).toEqual([]);
  expect(settings()).toContain("  models: []");
  expect(others(settings())).toEqual(others(before));
});

test("one no panel could be read by is refused in words, and the file kept", async () => {
  await models.look(lab.folder);
  const before = settings();
  expect(await models.add("lab/a-model")).toBe(false);
  expect(models.state.change).toMatchObject({
    kind: "refused",
    said: expect.stringContaining("lab/a-model is given twice"),
  });
  expect(settings()).toBe(before);
  expect(readers()).toHaveLength(1);
});

test("a folder inside a paper has that paper's list, and one of its own keeps the other's as it is", async () => {
  const inside = join(lab.folder, "new");
  mkdirSync(inside);
  // The engine gives a folder's full name, where Windows can have given its short one.
  const full = realpathSync.native;
  await models.look(inside);
  expect(models.state.list).toMatchObject({ kind: "read", paper: { project: full(lab.folder) } });
  expect(await models.add("ollama/b:8b")).toBe(true);
  const above = settings();
  expect(above).toContain("ollama/b:8b");

  const own = join(inside, "paper.yaml");
  writeFileSync(own, "title: Another paper\n");
  await models.look(inside);
  expect(models.state.list).toMatchObject({ paper: { project: full(inside), models: [] } });
  rmSync(own);
  expect(await models.add("ollama/c:8b")).toBe(false);
  expect(models.state.change).toMatchObject({ kind: "other-paper" });
  expect(settings()).toBe(above);
  expect(readers()).toHaveLength(2);
});

test("a folder with no paper is said to have none, and a list it cannot read says why", async () => {
  await models.look(import.meta.dirname);
  expect(models.state.list).toMatchObject({ kind: "no-paper" });
  writeFileSync(join(lab.folder, "paper.yaml"), "title: A paper\nreview:\n  models: [nobody/x]\n");
  await models.look(lab.folder);
  expect(models.state.list).toMatchObject({
    kind: "unread",
    said: expect.stringContaining("no provider called 'nobody'"),
  });
});
