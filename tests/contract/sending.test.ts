// What the app takes for granted of a panel: that the engine says what it would send without sending
// it, and that on a yes it sends that, with the key of that run, and nothing else.

import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import type { Place } from "../../src/engine/client.ts";
import { type Sending, sendingOf } from "../../src/engine/sending.ts";
import { Panel } from "../../src/panel/panel.ts";
import { Turns } from "../../src/project/turns.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "../support/keys.ts";
import { Lab, VARIABLE } from "../support/lab.ts";
import { StandInStore } from "../support/letters.ts";
import { SENDING } from "../support/sending.ts";

const KEY = "invented-key-of-nobody";
let engine: PinnedEngine;
let lab: Lab;
let place: Place;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(() => engine.stop());
beforeEach(async () => {
  lab = await Lab.open();
  place = { variable: VARIABLE, address: lab.address };
});
afterEach(() => lab.close());

/** The panel as the page has it. The key is added to a run here, as the shell adds it. */
function panel() {
  const keys = new StandInKeys();
  const run: PinnedEngine["client"]["run"] = (job, on) => {
    const given = job.keys?.map((one) => ({ ...one, key: KEY }));
    return engine.client.run({ ...job, ...(given && { keys: given }) }, on);
  };
  const providers = new Providers({ run }, keys);
  return { keys, panel: new Panel(new Turns({ run }), providers, new StandInStore()) };
}

const shown = ({ state: { phase } }: Panel): Sending => {
  if (phase.kind !== "shown") throw new Error(JSON.stringify(phase));
  return phase.sending;
};
const printed = ({ state: { phase } }: Panel) => (phase.kind === "ended" ? phase.printed : "");

test("the engine says all that the page shows, and sends nothing", async () => {
  const { panel: one } = panel();
  await one.look(lab.folder);
  const sending = shown(one);
  for (const [part, value] of Object.entries(SENDING)) {
    expect(sending, part).toHaveProperty(part);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      for (const inner of Object.keys(value)) expect(sending, part).toHaveProperty([part, inner]);
    }
  }
  expect(sending.calls[0]).toEqual(
    expect.objectContaining({
      reviewer: expect.any(String),
      reader: "lab/a-model",
      goes: "this-machine",
    }),
  );
  const [recipient] = sending.to;
  for (const part of Object.keys(SENDING.to[0] ?? {})) expect(recipient).toHaveProperty(part);
  expect(recipient).toMatchObject({ builtin: false, base_url: lab.address, terms: null });
  expect(sending.sends.files[0]).toEqual({ name: "manuscript/main.md", note: expect.any(String) });
  expect(lab.calls).toEqual([]);
  // There is no key, so there is nothing to agree to.
  await one.send();
  expect(lab.calls).toEqual([]);
});

test("on a yes the provider has what was shown, with the key, and the round is not sent again", async () => {
  const { keys, panel: one } = panel();
  await keys.keep(place, KEY);
  await one.look(lab.folder);
  const { size, round } = shown(one);
  expect(round).toBe(1);
  await one.send();
  expect(one.state.phase).toMatchObject({ kind: "ended", outcome: { kind: "done", exit: 0 } });
  expect(lab.calls).toHaveLength(size.calls);
  for (const call of lab.calls) {
    expect(call.key).toBe(`Bearer ${KEY}`);
    expect(call.asked).toContain("We counted.");
  }
  expect(printed(one)).not.toContain(KEY);
  await one.look(lab.folder);
  // The round is complete, so what comes next is another.
  expect(shown(one).round).toBe(2);
});

test("a round that waits for a person alone is shown as that, and has nothing to send", async () => {
  lab.panel("lab/a-model", "A colleague");
  const { keys, panel: one } = panel();
  await keys.keep(place, KEY);
  await one.look(lab.folder);
  expect(shown(one).waiting).toEqual([{ reviewer: "statistics", reader: "A colleague" }]);
  await one.send();
  expect(lab.calls).toHaveLength(1);
  // The model's reading is filed, and the round is not complete.
  expect(printed(one)).toContain("Filed 1 of 1");
  expect(one.state.phase).toMatchObject({ outcome: { kind: "done", exit: 1 } });
  await one.look(lab.folder);
  expect(shown(one)).toMatchObject({ size: { calls: 0 }, as_text: null, fingerprint: null });
  expect(shown(one).waiting).toEqual([{ reviewer: "statistics", reader: "A colleague" }]);
});

test("two names of a paper's for one service are given its key once", async () => {
  lab.twin();
  const { keys, panel: one } = panel();
  await keys.keep(place, KEY);
  await one.look(lab.folder);
  const { to, size } = shown(one);
  expect(to).toHaveLength(2);
  await one.send();
  expect(lab.calls).toHaveLength(size.calls);
});

test("where Ollama has not said where one model runs, what would go is shown, and a run sends nothing", async () => {
  lab.reads("lab/a-model", "ollama/b:8b");
  const { keys, panel: one } = panel();
  await keys.keep(place, KEY);
  await one.look(lab.folder);
  const sending = shown(one);
  expect(sending.to.map(({ provider, goes }) => [provider, goes])).toEqual([
    ["lab", "this-machine"],
    ["ollama", "not-known"],
  ]);
  expect(new Set(sending.calls.map(({ reader, goes }) => `${reader} ${goes}`))).toEqual(
    new Set(["lab/a-model this-machine", "ollama/b:8b not-known"]),
  );
  expect(sending.to[1]?.where).toMatch(/not known whether/);
  expect(sending.stops).toEqual([expect.stringContaining("not known")]);
  await one.send();
  expect(one.state.phase.kind).toBe("shown");
  // Nor does the engine send it to those it knows the place of, were it asked to.
  const { fingerprint: agreed, round } = sending;
  const values = { run: true, yes: true, agreed, round };
  const job = { command: "review", values, folder: lab.folder, keys: [{ ...place, key: KEY }] };
  let said = "";
  const outcome = await engine.client.run(job, (event) => {
    if (event.kind === "output") said += event.text;
  }).ended;
  expect(outcome).toMatchObject({ kind: "done" });
  expect(outcome).not.toMatchObject({ exit: 0 });
  expect(said).toMatch(/Ollama was not asked/);
  expect(lab.calls).toEqual([]);
});

test("of a model that leaves and one not known, both Ollama's, only each call says which it is", async () => {
  lab.reads("ollama/b:8b", "ollama/b:cloud");
  const { panel: one } = panel();
  await one.look(lab.folder);
  const { to, calls, stops } = shown(one);
  expect(to.map(({ provider, goes }) => [provider, goes])).toEqual([["ollama", "passed-on"]]);
  expect(new Set(calls.map(({ reader, goes }) => `${reader} ${goes}`))).toEqual(
    new Set(["ollama/b:8b not-known", "ollama/b:cloud passed-on"]),
  );
  expect(stops).toEqual([expect.stringContaining("not known")]);
});

test("the list names a model as the calls do, so what is said of it can be compared", async () => {
  lab.reads("lab/a-model", "ollama/b:8b", "ollama/b:cloud");
  const { panel: one } = panel();
  await one.models.look(lab.folder);
  const { list } = one.models.state;
  await one.look(lab.folder);
  const goes = (each: readonly { reader: string; goes: string }[]) =>
    new Map(each.map((of) => [of.reader, of.goes]));
  expect(list.kind === "read" && goes(list.paper.models)).toEqual(goes(shown(one).calls));
});

test("a paper that would write what is sent somewhere else is not even prepared", async () => {
  lab.settings("paths: {build: ../elsewhere-of-the-author}");
  const { panel: one } = panel();
  await one.look(lab.folder);
  expect(one.state.phase).toMatchObject({ kind: "unshown", outcome: { exit: 2 } });
  expect(one.state.phase).toHaveProperty("said", expect.stringContaining("`paths.build`"));
});

test("a paper changed since it was shown is not sent", async () => {
  const { keys, panel: one } = panel();
  await keys.keep(place, KEY);
  await one.look(lab.folder);
  lab.write("We counted twice.");
  await one.send();
  expect(one.state.phase).toMatchObject({ kind: "ended", outcome: { kind: "done", exit: 2 } });
  expect(printed(one)).toContain("nothing was sent");
  expect(lab.calls).toEqual([]);
});

test("a paper that names no model is answered with the engine's reason", async () => {
  const values = { run: true, dry_run: true, json: true };
  const folder = import.meta.dirname;
  const outcome = await engine.client.run({ command: "review", values, folder }, () => {}).ended;
  expect(outcome).toMatchObject({ kind: "done", exit: 2 });
  expect(sendingOf(outcome)).toBeNull();
});
