// What the app takes for granted of the list of a panel's models: that the engine says it, writes
// one line of the paper's settings and keeps the rest, and refuses what no panel could be read by.

import { readFileSync, writeFileSync } from "node:fs";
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
    { reader: "lab/a-model", provider: "lab", model: "a-model", goes: "this-machine" },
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

test("a model is added and taken off, and every other line of the settings is kept", async () => {
  lab.settings("# What the authors wrote for themselves.");
  const before = settings();
  await models.look(lab.folder);
  expect(await models.add("ollama/b:cloud")).toBe(true);
  expect(readers().map((one) => [one.reader, one.goes])).toEqual([
    ["lab/a-model", "this-machine"],
    ["ollama/b:cloud", "passed-on"],
  ]);
  const others = (text: string) => text.split("\n").filter((one) => !one.startsWith("  models:"));
  expect(others(settings())).toEqual(others(before));
  await models.remove("lab/a-model");
  await models.remove("ollama/b:cloud");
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
