import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { POPPLER_FILES } from "../../scripts/engine-layout.ts";
import {
  type Crates,
  cratesIn,
  licencesPage,
  npmIn,
  PROGRAMS,
  programsIn,
  pythonIn,
  sourceNotice,
  TEXTS,
  unowned,
  usedBy,
  withoutManager,
} from "../../scripts/licences.ts";
import { pinsOf } from "../../scripts/programs.ts";

const one = (name: string, text: string) => ({
  name,
  version: "1.0",
  licence: "MIT",
  texts: [text],
});

describe("the page of licences", () => {
  test("names all that is carried, and gives a text that several share once", () => {
    const page = licencesPage([
      one("beta", "Do as\r\nyou like. "),
      one("Alpha", "Do as\nyou like."),
    ]);
    expect(page.match(/Do as\nyou like\./g)).toHaveLength(1);
    expect(page.indexOf("Alpha 1.0")).toBeLessThan(page.indexOf("beta 1.0"));
  });

  test("is not made while one has no text, or an empty one", () => {
    expect(() => licencesPage([{ ...one("alpha", ""), texts: [] }])).toThrow("alpha 1.0");
    expect(() => licencesPage([one("beta", " \n")])).toThrow("beta 1.0");
    expect(() => licencesPage([{ ...one("gamma", "a text"), licence: "" }])).toThrow("gamma 1.0");
  });
});

test("the notice says where the source of each GPL program is, and names each file", () => {
  const pins = pinsOf(readFileSync("engine/programs.json", "utf-8"));
  const notice = sourceNotice(pins);
  expect(notice).toContain("https://github.com/BasileChretien/manuscript-guard-desktop/releases");
  const sources = [pins.pandoc, pins.poppler].flatMap(({ source = [] }) => source);
  expect(sources).toHaveLength(4);
  for (const { name, url } of sources) {
    expect(notice).toContain(name);
    expect(notice).toContain(url);
  }
});

test("the window's npm packages are listed, and not those that only build it", () => {
  const lock = {
    packages: {
      "": {},
      "node_modules/react": {},
      "node_modules/vite": { dev: true },
      "node_modules/typescript": { devOptional: true },
      "node_modules/esbuild-win32": { optional: true },
    },
  };
  expect(usedBy(lock)).toEqual(["node_modules/react"]);
});

describe("what no package manager describes", () => {
  const known = withoutManager();

  test("has its text", () => {
    for (const { name, texts } of known) {
      expect(texts.length, name).toBeGreaterThan(0);
      for (const text of texts) expect(text.trim().length, name).toBeGreaterThan(200);
    }
  });

  test("covers each program and library of poppler that is carried", () => {
    const all = [...known, ...PROGRAMS];
    expect(unowned(POPPLER_FILES, all)).toEqual([]);
    expect(unowned(["C:\\a\\Zlib.dll", "/a/other.DLL", "a/new.exe", "a/read.me"], all)).toEqual([
      "/a/other.DLL",
      "a/new.exe",
    ]);
  });
});

describe("in a folder", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "mgd-licences-"));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const put = (text: string, ...names: string[]): string => {
    const file = join(folder, ...names);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
  };

  test("a crate is listed when the app is made of it, and not when it only builds the app", () => {
    const crate = (id: string, source: string | null = "registry") => ({
      id,
      name: id,
      version: "1.0",
      license: "MIT",
      repository: null,
      source,
      manifest_path: put("", id, "Cargo.toml"),
    });
    const on = (pkg: string, kind: string | null) => ({ pkg, dep_kinds: [{ kind }] });
    const metadata: Crates = {
      packages: [crate("app", null), crate("used"), crate("deep"), crate("builds"), crate("tests")],
      workspace_members: ["app"],
      resolve: {
        nodes: [
          { id: "app", deps: [on("used", null), on("builds", "build"), on("tests", "dev")] },
          { id: "used", deps: [on("deep", null)] },
          { id: "deep", deps: [] },
          { id: "builds", deps: [] },
          { id: "tests", deps: [] },
        ],
      },
    };
    put("the text of used", "used", "LICENSE-MIT");
    put("the text of deep", "deep", "LICENSES", "MIT.txt");
    expect(cratesIn(metadata).map(({ name, texts }) => [name, texts])).toEqual([
      ["used", ["the text of used"]],
      ["deep", ["the text of deep"]],
    ]);
  });

  test("an npm package that brings no text has the one kept here, and a mere name is no text", () => {
    const listed = (name: string, version: string) => {
      put(JSON.stringify({ name, version, license: "MIT" }), name, "package.json");
      return join(folder, name);
    };
    const brings = listed("brings", "1.0");
    put("its own text", "brings", "license");
    const kept = listed("client-only", "0.0.1");
    const dialog = listed("@tauri-apps/plugin-dialog", "2.9.0");
    put("PackageLicenseDeclared: MIT", "@tauri-apps/plugin-dialog", "LICENSE.spdx");
    const none = listed("nobody-knows", "1.0");

    const found = npmIn([brings, kept, dialog, none]);
    expect(found[0]?.texts).toEqual(["its own text"]);
    expect(found[1]?.texts[0]).toContain("Meta Platforms");
    expect(found[2]?.texts[0]).toContain("Tauri Apps");
    expect(found[3]?.texts).toEqual([]);
    expect(() => licencesPage(found)).toThrow("nobody-knows 1.0");
  });

  test("Python, pandoc and poppler have the texts their own projects put beside them", () => {
    const pin = (version: string) => ({ version, url: "", sha256: "", folder: "" });
    const pins = { python: pin("3"), pandoc: pin("4"), poppler: pin("5") };
    for (const { texts } of PROGRAMS) for (const text of texts) put(`in ${text}`, text);
    const found = programsIn(folder, pins);
    expect(found.map(({ name, version }) => `${name} ${version}`)).toEqual([
      "Python 3",
      "pandoc 4",
      "poppler 5",
    ]);
    expect(found[1]?.texts).toEqual([
      "in pandoc/COPYRIGHT.txt",
      "in poppler/share/poppler/COPYING.gpl2",
    ]);
    rmSync(join(folder, "pandoc", "COPYRIGHT.txt"));
    expect(() => programsIn(folder, pins)).toThrow("COPYRIGHT.txt");
  });

  test("a Python package is listed as its own record says", () => {
    const record =
      "Metadata-Version: 2.4\nName: thing\nVersion: 3.1\nLicense-Expression: MIT\n\nName: no\n";
    put(record, "thing-3.1.dist-info", "METADATA");
    put("the text of thing", "thing-3.1.dist-info", "licenses", "LICENSE");
    put("", "thing", "__init__.py");
    expect(pythonIn(folder)).toEqual([
      { name: "thing", version: "3.1", licence: "MIT", texts: ["the text of thing"] },
    ]);
    const older = "Name: thing\nVersion: 3.1\nClassifier: License :: OSI Approved :: MIT License\n";
    put(older, "thing-3.1.dist-info", "METADATA");
    expect(pythonIn(folder)[0]?.licence).toBe("MIT License");
  });
});

test("every text kept here is there for something the app carries", () => {
  const listed: { texts: string[] }[] = JSON.parse(
    readFileSync(join(TEXTS, "carried.json"), "utf-8"),
  );
  const used = new Set(listed.flatMap(({ texts }) => texts));
  const packages = readFileSync("Cargo.lock", "utf-8") + readFileSync("package-lock.json", "utf-8");
  const names = packages.replaceAll("@", "").replaceAll("/", "-");
  const idle = readdirSync(TEXTS).filter(
    (file) => file !== "carried.json" && !used.has(file) && !names.includes(basename(file, ".txt")),
  );
  expect(idle).toEqual([]);
});
