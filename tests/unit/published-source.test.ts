import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { pinsOf } from "../../scripts/programs.ts";
import { notesOf, pageOf, sourcesOf, tagOf, unpublished } from "../../scripts/published-source.ts";

const pins = pinsOf(readFileSync("engine/programs.json", "utf-8"));

test("the release is named for what is carried, so another version has another one", () => {
  expect(tagOf(pins)).toBe(`source-pandoc-${pins.pandoc.version}-poppler-${pins.poppler.version}`);
  expect(pageOf(pins)).toMatch(/^https:\/\/github\.com\/.*\/releases\/tag\/source-pandoc-/);
  const next = { ...pins, poppler: { ...pins.poppler, version: "99.1" } };
  expect(tagOf(next)).not.toBe(tagOf(pins));
});

test("its notes name each file, its SHA-256 and where it is from", () => {
  expect(sourcesOf(pins)).toHaveLength(4);
  for (const { name, url, sha256 } of sourcesOf(pins)) {
    for (const said of [name, url, sha256]) expect(notesOf(pins)).toContain(said);
  }
  // GitHub would show a sentence cut where its line ends.
  const lines = notesOf(pins)
    .split("\n")
    .filter((line) => line && !line.startsWith("|"));
  for (const line of lines) expect(line).toMatch(/^[A-Z`].*\.$/);
});

describe("what GitHub has", () => {
  let site: Server;
  let api: string;
  let status: number;
  let assets: { name: string; digest: string | null; state: string }[];

  beforeEach(async () => {
    status = 200;
    assets = sourcesOf(pins).map(({ name, sha256 }) => ({
      name,
      digest: `sha256:${sha256}`,
      state: "uploaded",
    }));
    site = createServer((request, answer) => {
      answer.statusCode = request.url?.endsWith(`/releases/tags/${tagOf(pins)}`) ? status : 404;
      answer.end(JSON.stringify({ assets }));
    });
    await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
    api = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  });
  afterEach(() => new Promise((done) => site.close(done)));

  const first = sourcesOf(pins)[0]?.name;

  test("is all of it, to the byte", async () => {
    expect(await unpublished(pins, api)).toEqual([]);
  });

  test("lacks a file that is not there, is of other bytes, or did not arrive whole", async () => {
    const [one, ...others] = assets;
    if (!one) throw new Error("no source is pinned");
    for (const changed of [
      [],
      [{ ...one, digest: `sha256:${"0".repeat(64)}` }],
      [{ ...one, digest: null }],
      [{ ...one, state: "starter" }],
    ]) {
      assets = [...changed, ...others];
      expect(await unpublished(pins, api)).toEqual([first]);
    }
  });

  test("lacks all of it where there is no such release, or only a draft", async () => {
    status = 404;
    expect(await unpublished(pins, api)).toEqual(sourcesOf(pins).map(({ name }) => name));
  });

  test("is not known when GitHub does not say", async () => {
    status = 403;
    await expect(unpublished(pins, api)).rejects.toThrow("403");
  });
});
