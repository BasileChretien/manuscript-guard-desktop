import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { archiveOf, pinsOf } from "../../scripts/programs.ts";

const RIGHT = Buffer.from("the program as it was released");
const CHANGED = Buffer.from("the program as it was Released");
const sha256 = createHash("sha256").update(RIGHT).digest("hex");

describe("a program the app brings", () => {
  let cache: string;
  let site: Server;
  let url: string;
  let served: Buffer;
  let asked: number;

  beforeEach(async () => {
    cache = mkdtempSync(join(tmpdir(), "mgd-programs-"));
    served = RIGHT;
    asked = 0;
    site = createServer((request, answer) => {
      asked += 1;
      answer.statusCode = request.url === "/a%2Bb.zip" ? 200 : 404;
      answer.end(served);
    });
    await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
    url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/a%2Bb.zip`;
  });
  afterEach(async () => {
    await new Promise((done) => site.close(done));
    rmSync(cache, { recursive: true, force: true });
  });

  const program = () => ({ version: "1", url, sha256, folder: "a" });

  test("is fetched once, and kept under its own name", async () => {
    const file = await archiveOf(program(), cache);
    expect(readFileSync(file)).toEqual(RIGHT);
    expect(file).toBe(join(cache, "a+b.zip"));
    expect(await archiveOf(program(), cache)).toBe(file);
    expect(asked).toBe(1);
  });

  test("is kept under the name its pin gives, where it gives one", async () => {
    const file = await archiveOf({ ...program(), name: "a-source.zip" }, cache);
    expect(file).toBe(join(cache, "a-source.zip"));
  });

  test("is refused with one byte changed, and not kept", async () => {
    served = CHANGED;
    await expect(archiveOf(program(), cache)).rejects.toThrow("SHA-256");
    expect(readdirSync(cache)).toEqual([]);
  });

  test("is fetched again when a byte of the kept one has changed", async () => {
    writeFileSync(join(cache, "a+b.zip"), CHANGED);
    expect(readFileSync(await archiveOf(program(), cache))).toEqual(RIGHT);
    served = CHANGED;
    writeFileSync(join(cache, "a+b.zip"), CHANGED);
    await expect(archiveOf(program(), cache)).rejects.toThrow("SHA-256");
    expect(readdirSync(cache)).toEqual([]);
  });

  test("that its site does not have is said", async () => {
    const absent = { ...program(), url: url.replace("a%2Bb", "other") };
    await expect(archiveOf(absent, cache)).rejects.toThrow("404");
    expect(existsSync(join(cache, "other.zip"))).toBe(false);
  });
});

describe("the pins", () => {
  const text = readFileSync("engine/programs.json", "utf-8");

  test("name each program, over https and by its hash", () => {
    expect(Object.keys(pinsOf(text))).toEqual(["python", "pandoc", "poppler"]);
  });

  test.each([
    ["no hash", { sha256: "" }],
    ["half a hash", { sha256: sha256.slice(32) }],
    ["an address that is not https", { url: "http://example.org/a.zip" }],
    ["no folder", { folder: undefined }],
    ["a folder outside the archive", { folder: "../a" }],
    ["no source", { source: undefined }],
    ["an empty list of sources", { source: [] }],
    ["a source with no hash", { source: [{ name: "a.zip", url: "https://example.org/a.zip" }] }],
    [
      "a source named outside its folder",
      { source: [{ name: "../a", url: "https://a.b", sha256 }] },
    ],
  ])("with %s are refused", (_, wrong) => {
    const pins = JSON.parse(text);
    pins.pandoc = { ...pins.pandoc, ...wrong };
    expect(() => pinsOf(JSON.stringify(pins))).toThrow("pandoc");
    delete pins.pandoc;
    expect(() => pinsOf(JSON.stringify(pins))).toThrow("pandoc");
  });
});
