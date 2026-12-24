import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { POPPLER_FILES } from "../../scripts/engine-layout.ts";
import {
  type Crates,
  cratesIn,
  haskellIn,
  licencesPage,
  npmIn,
  PROGRAMS,
  programsIn,
  pythonIn,
  sourceNotice,
  stale,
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
  // GHC's own libraries and the GMP they hold are in no such file, so their entries say where.
  for (const name of ["GHC's own libraries", "GMP"]) {
    const one = withoutManager().find((listed) => listed.name === name);
    expect(one?.version, name).toMatch(/^\d/);
    expect(one?.source, name).toMatch(/ghc-9\.10\.3-src\.tar\.xz$/);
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

  test("covers what is inside a Python package's compiled part, and not only programs", () => {
    const compiled = ["rpds/rpds.cp313-win_amd64.pyd", "a/python/new.pyd", "python/DLLs/_ssl.pyd"];
    expect(unowned(compiled, known)).toEqual(["a/python/new.pyd"]);
  });

  test("was read for the releases carried, and is refused beside any other", () => {
    const pins = pinsOf(readFileSync("engine/programs.json", "utf-8"));
    const lock = readFileSync("engine/uv.lock", "utf-8");
    const packages = [...lock.matchAll(/^name = "(.+)"\r?\nversion = "(.+)"/gm)].map(
      ([, name = "", version]) => ({ name, version }),
    );
    expect(stale(pins, packages)).toEqual([]);
    // Another build of the same version may have other libraries inside.
    const rebuilt = { ...pins, poppler: { ...pins.poppler, sha256: "0".repeat(64) } };
    expect(stale(rebuilt, packages)).toEqual(["poppler"]);
    const newer = packages.map((one) => (one.name === "pyyaml" ? { ...one, version: "99" } : one));
    expect(stale(pins, newer)).toEqual(["PyYAML 6.0.5"]);
  });
});

describe("the libraries inside pandoc", () => {
  const all: { name: string; version: string }[] = JSON.parse(
    readFileSync(join(TEXTS, "pandoc.json"), "utf-8"),
  );
  const whole = all.map(({ name, version }) => `${name}-${version}`);
  /** A program that names each library listed but those `without`, and `more`. */
  const program = (more: string[] = [], without: string[] = []) => {
    const names = whole.filter((name) => !without.includes(name));
    return `MZ\0${[...names.map((name) => `${name}-f1a2`), ...more].join("\0..\0")}\0`;
  };

  test("are listed with their text and the address of their exact source", () => {
    const found = haskellIn(program());
    expect(found).toHaveLength(all.length);
    expect(found.find(({ name }) => name === "texmath")).toMatchObject({
      version: "0.13.1.1",
      licence: "GPL-2.0-or-later",
      source: "https://hackage.haskell.org/package/texmath-0.13.1.1",
    });
    expect(() => licencesPage(found)).not.toThrow();
  });

  test("are known by a shortened name or version too", () => {
    const cut = program(["commonmark-ex_-0.2.6-789"], ["commonmark-extensions-0.2.6"]);
    expect(() => haskellIn(cut)).not.toThrow();
    const cutToo = program(["yaml-0.11.11_-b0"], ["yaml-0.11.11.2"]);
    expect(() => haskellIn(cutToo)).not.toThrow();
  });

  test("stop the package when more or fewer are cut to one name than are listed", () => {
    const cut = ["aa", "bb", "cc"].map((build) => `crypton-x509-_-1.9.0-${build}`);
    expect(() => haskellIn(program(cut))).not.toThrow();
    expect(() => haskellIn(program([...cut, "crypton-x509-_-1.9.0-dd"]))).toThrow("crypton-x509-_");
    expect(() => haskellIn(program(cut.slice(1)))).toThrow("crypton-x509-_");
    // ansi-terminal has the letters of this cut name and is too short to be cut, as is text's version.
    const types = ["ansi-terminal_-1.1.3-aa", "ansi-terminal_-1.1.3-bb"];
    expect(() => haskellIn(program(types.slice(1)))).not.toThrow();
    expect(() => haskellIn(program(types))).toThrow("ansi-terminal_");
    expect(() => haskellIn(program(["text-2.1_-aa"]))).toThrow("text-2.1_");
  });

  test("stop the package when one that is listed is no longer named", () => {
    expect(() => haskellIn(program([], ["text-2.1.3"]))).toThrow("text 2.1.3");
    const found = haskellIn(program([], ["ansi-terminal-1.1.3"]));
    expect(found.map(({ name }) => name)).toContain("ansi-terminal");
    // It is let through with its twin alone.
    const neither = program([], ["ansi-terminal-1.1.3", "ansi-terminal-types-1.1.3"]);
    expect(() => haskellIn(neither)).toThrow("ansi-terminal 1.1.3, ansi-terminal-types 1.1.3");
  });

  test("stop the package when the program names one that is not listed, or none at all", () => {
    expect(() => haskellIn(program(["newcomer-1.0-ab"]))).toThrow("newcomer-1.0");
    expect(() => haskellIn(program(["text-2.1.4-f1"]))).toThrow("text-2.1.4");
    expect(() => haskellIn(program(["commonmark-ex_-0.9-789"]))).toThrow("commonmark-ex_-0.9");
    expect(() => haskellIn("MZ, and no name")).toThrow("names no library");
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
    put("the text of its tables", "deep", "src", "tables", "LICENSE-UNICODE");
    put("fn main() {}", "deep", "src", "license.rs");
    expect(cratesIn(metadata).map(({ name, texts }) => [name, texts])).toEqual([
      ["used", ["the text of used"]],
      ["deep", ["the text of deep", "the text of its tables"]],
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
    put("the text of a part", "client-only", "vendor", "x", "LICENSE");
    const dialog = listed("@tauri-apps/plugin-dialog", "2.9.0");
    put("PackageLicenseDeclared: MIT", "@tauri-apps/plugin-dialog", "LICENSE.spdx");
    const none = listed("nobody-knows", "1.0");
    put("the text of a part", "nobody-knows", "vendor", "x", "LICENSE");

    const found = npmIn([brings, kept, dialog, none]);
    expect(found[0]?.texts).toEqual(["its own text"]);
    expect(found[1]?.texts[0]).toContain("Meta Platforms");
    expect(found[1]?.texts[1]).toBe("the text of a part");
    expect(found[2]?.texts[0]).toContain("Tauri Apps");
    expect(found[3]?.texts).toEqual([]);
    expect(() => licencesPage(found)).toThrow("nobody-knows 1.0");
  });

  test("Python, pandoc and poppler have the texts their own projects put beside them", () => {
    const pin = (version: string) => ({ version, url: "", sha256: "", folder: "" });
    const pins = { python: pin("3"), pandoc: pin("4"), poppler: pin("5") };
    const inRuntime = PROGRAMS.flatMap(({ texts }) => texts);
    for (const text of inRuntime) put(`in ${text}`, text);
    const found = programsIn(folder, pins);
    expect(found.map(({ name, version }) => `${name} ${version}`)).toEqual([
      "Python 3",
      "pandoc 4",
      "poppler 5",
      "poppler-data 0.4.12",
    ]);
    // Xpdf, which poppler is made from, is under version 2 or 3 and no later one.
    expect(found[2]?.licence).toBe("GPL-2.0-only OR GPL-3.0-only");
    expect(found[2]?.texts.join()).toContain("Version 3, 29 June 2007");
    expect(found[3]?.licence).toContain("Adobe");
    expect(found[1]?.texts).toEqual([
      "in pandoc/COPYRIGHT.txt",
      "in poppler/share/poppler/COPYING.gpl2",
      expect.stringContaining("Version 3, 29 June 2007"),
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
    const files = ["thing-3.1.dist-info/METADATA", "thing-3.1.dist-info/licenses/LICENSE"];
    const recorded = (...more: string[]) =>
      put(
        [...files, ...more].map((file) => `${file},,`).join("\r\n"),
        files[0] ?? "",
        "..",
        "RECORD",
      );
    recorded("thing/__init__.py");
    expect(pythonIn(folder)).toEqual([
      { name: "thing", version: "3.1", licence: "MIT", texts: ["the text of thing"] },
    ]);
    const older = "Name: thing\nVersion: 3.1\nClassifier: License :: OSI Approved :: MIT License\n";
    put(older, "thing-3.1.dist-info", "METADATA");
    expect(pythonIn(folder)[0]?.licence).toBe("MIT License");

    put("the text of its data", "thing", "data", "colours_LICENSE.txt");
    recorded("thing/__init__.py", "thing/data/colours_LICENSE.txt");
    expect(pythonIn(folder)[0]).toMatchObject({
      licence: "MIT License, and those of what it carries",
      texts: ["the text of thing", "the text of its data"],
    });
  });
});

test("every text kept here is there for something the app carries", () => {
  const { listed }: { listed: { texts: string[] }[] } = JSON.parse(
    readFileSync(join(TEXTS, "carried.json"), "utf-8"),
  );
  const used = new Set([
    ...["carried.json", "pandoc.json"],
    ...listed.flatMap(({ texts }) => texts),
    ...PROGRAMS.flatMap(({ kept = [] }) => kept),
  ]);
  const packages = readFileSync("Cargo.lock", "utf-8") + readFileSync("package-lock.json", "utf-8");
  const names = packages.replaceAll("@", "").replaceAll("/", "-");
  const idle = readdirSync(TEXTS).filter(
    (file) => !used.has(file) && !names.includes(basename(file, ".txt")),
  );
  expect(idle).toEqual([]);
});
