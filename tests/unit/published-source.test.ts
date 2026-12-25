import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { pinsOf } from "../../scripts/programs.ts";
import {
  commandsOf,
  notesOf,
  pageOf,
  sourcesOf,
  tagOf,
  unpublished,
} from "../../scripts/published-source.ts";

const pins = pinsOf(readFileSync("engine/programs.json", "utf-8"));

test("the release is named for the versions carried", () => {
  const { pandoc, poppler } = pins;
  expect(tagOf(pins)).toMatch(/-[0-9a-f]{8}$/);
  expect(tagOf(pins)).toContain(`source-pandoc-${pandoc.version}-poppler-${poppler.version}-`);
  expect(pageOf(pins)).toMatch(/^https:\/\/github\.com\/.*\/releases\/tag\/source-pandoc-/);
});

// poppler can be built again without another version. The page of the build before has to stay.
test("other files under the same versions have another page", () => {
  const { source = [] } = pins.poppler;
  expect(source).toHaveLength(3);
  for (const changed of source) {
    const others = source.map((one) =>
      one === changed ? { ...one, sha256: "0".repeat(64) } : one,
    );
    const next = { ...pins, poppler: { ...pins.poppler, source: others } };
    expect(tagOf(next), changed.name).not.toBe(tagOf(pins));
  }
});

test("the commands to publish it name the page, its notes and each file", () => {
  const names = sourcesOf(pins).map(({ name }) => name);
  const [draft, open] = commandsOf(pins, names).map(({ command }) => command);
  expect(draft).toContain(`gh release create ${tagOf(pins)} --draft --latest=false `);
  expect(draft).toContain("--notes-file release/source.md");
  for (const name of names) expect(draft).toContain(`release/source/${name}`);
  expect(open).toBe(`gh release edit ${tagOf(pins)} --draft=false --latest=false`);
});

test("a page that is open and lacks a file is given that file, and is not made again", () => {
  const [, lacking = ""] = sourcesOf(pins).map(({ name }) => name);
  expect(commandsOf(pins, [lacking]).map(({ command }) => command)).toEqual([
    `gh release upload ${tagOf(pins)} --clobber release/source/${lacking}`,
  ]);
});

test("its notes name each file, its SHA-256 and where it is from", () => {
  expect(sourcesOf(pins)).toHaveLength(4);
  for (const { name, url, sha256 } of sourcesOf(pins)) {
    for (const said of [name, url, sha256]) expect(notesOf(pins)).toContain(said);
  }
  // GitHub puts beside them two archives of the app's own code, under a name that misleads.
  expect(notesOf(pins)).toContain("Source code (zip)");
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
