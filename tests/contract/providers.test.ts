// What the app takes for granted of the engine's providers, and of the shell's own names for two.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { type Provider, placeOf, providersOf } from "../../src/engine/providers.ts";
import { OPENROUTER } from "../../src/settings/providers.ts";
import window from "../../src-tauri/capabilities/main.json" with { type: "json" };
import { PROVIDERS } from "../support/keys.ts";

let engine: PinnedEngine;
let providers: Provider[];

beforeAll(async () => {
  engine = startPinnedEngine();
  const values = { providers: true, json: true };
  const outcome = await engine.client.run({ command: "review", values }, () => {}).ended;
  providers = providersOf(outcome) ?? [];
});
afterAll(() => engine.stop());

const shell = (file: string) =>
  readFileSync(join(import.meta.dirname, "../../src-tauri/src", file), "utf-8");
const named = (name: string) => providers.find((one) => one.name === name);
const terms = () =>
  providers.flatMap((one) => [one.terms, one.terms_passed_on].filter((said) => said !== null));

test("every provider has the parts the screens read", () => {
  const [one] = PROVIDERS.providers;
  expect(providers.length).toBeGreaterThan(8);
  for (const provider of providers) {
    expect(provider).toMatchObject({ name: expect.any(String), base_url: expect.any(String) });
    for (const part of Object.keys(one ?? {})) expect(provider).toHaveProperty(part);
  }
  for (const said of terms()) {
    for (const part of Object.keys(one?.terms ?? {})) expect(said).toHaveProperty(part);
    expect(["yes", "no", "depends"]).toContain(said.trains);
    expect(said.read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});

test("the key a sign-in makes is kept where the engine looks for OpenRouter's", () => {
  const openrouter = named("openrouter");
  expect(openrouter && placeOf(openrouter)).toEqual(OPENROUTER);
  expect(shell("openrouter.rs")).toContain(`const VARIABLE: &str = "${OPENROUTER.variable}";`);
  expect(shell("openrouter.rs")).toContain(`const ADDRESS: &str = "${OPENROUTER.address}";`);
});

test("Ollama is looked for where the engine asks it", () => {
  const { base_url, key } = named("ollama") ?? {};
  expect(key).toBeNull();
  expect(shell("ollama.rs")).toContain(`const ADDRESS: &str = "${base_url?.replace("/v1", "")}";`);
});

test("the window may open the pages the engine gives, and no other", () => {
  const opener = window.permissions.find((one) => typeof one === "object");
  const pages = terms().flatMap((said) => said.pages.map(({ url }) => url));
  expect(opener?.allow.map(({ url }) => url)).toEqual([...new Set(pages)].sort());
  // Tauri reads each as a pattern, in which these would let in another page.
  for (const page of pages) expect(page).not.toMatch(/[*?[\]]/);
});

test("the engine takes a job's keys, and only for a run that sends", async () => {
  const keys = [{ ...OPENROUTER, key: "invented-key-of-nobody" }];
  const job = { command: "stages", values: {}, keys };
  const outcome = await engine.client.run(job, () => {}).ended;
  // An engine that knows no keys would run it.
  expect(outcome).toMatchObject({ kind: "refused", said: expect.stringContaining("keys") });
  expect(JSON.stringify(outcome)).not.toContain("invented-key");
});
