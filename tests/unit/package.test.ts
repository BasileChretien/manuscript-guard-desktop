import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  copyPrograms,
  copyPython,
  isWhole,
  LANDMARK,
  markUnfinished,
  markWhole,
  POPPLER_FILES,
} from "../../scripts/engine-layout.ts";
import { naming, run } from "../../scripts/package-check.ts";
import {
  filled,
  identityOf,
  newestTool,
  packageVersion,
  TESTERS,
  UNSIGNED,
} from "../../scripts/package-manifest.ts";

describe("the package's version", () => {
  test("rises with the app's, and is one the Store takes", () => {
    const inOrder = [
      "0.1.0-alpha.0",
      "0.1.0-alpha.1",
      "0.1.0-alpha.12",
      "0.1.0-beta.0",
      "0.1.0-rc.1",
      "0.1.0",
      "0.1.1-alpha.0",
      "0.1.1",
      "0.2.0-alpha.0",
      "1.0.0",
    ].map((one) => packageVersion(one).split(".").map(Number));
    for (const parts of inOrder) {
      expect(parts).toHaveLength(4);
      // The Store refuses a first part of 0, and keeps the fourth for itself.
      expect(parts[0]).toBeGreaterThan(0);
      expect(parts[3]).toBe(0);
      for (const part of parts) expect(part).toBeLessThanOrEqual(65535);
    }
    const sorted = [...inOrder].sort((one, other) => {
      const at = one.findIndex((part, index) => part !== other[index]);
      return at < 0 ? 0 : (one[at] ?? 0) - (other[at] ?? 0);
    });
    expect(inOrder).toEqual(sorted);
    expect(new Set(inOrder.map(String)).size).toBe(inOrder.length);
  });

  test.each(["0.1", "0.1.0-nightly.1", "0.1.0-alpha", "0.1.0-alpha.300", "0.1.66", "v0.1.0"])(
    "%s is refused, since its place among the others is not known",
    (version) => {
      expect(() => packageVersion(version)).toThrow(version);
    },
  );
});

describe("the manifest", () => {
  const template = readFileSync("packaging/AppxManifest.xml", "utf-8");

  test("names the testers' package as unsigned, and leaves nothing to fill in", () => {
    const manifest = filled(template, TESTERS, "0.1.0-alpha.0");
    expect(manifest).toContain(UNSIGNED);
    expect(manifest).toContain('Version="1.1.0.0"');
    expect(manifest).not.toMatch(/\{[A-Z_]+\}/);
  });

  test("the Store's names are taken as Partner Center gives them", () => {
    const given = {
      name: "12345Someone.ManuscriptGuard",
      publisher: "CN=0A1B2C3D-0000-1111-2222-333344445555",
      title: "Manuscript Guard",
      publisherTitle: "Someone",
    };
    expect(identityOf(JSON.stringify(given))).toEqual(given);
    for (const key of Object.keys(given)) {
      expect(() => identityOf(JSON.stringify({ ...given, [key]: " " })), key).toThrow(key);
      expect(() => identityOf(JSON.stringify({ ...given, [key]: undefined })), key).toThrow(key);
    }
  });

  test("the testers' publisher is refused as the Store's", () => {
    expect(() => identityOf(JSON.stringify(TESTERS))).toThrow("publisher");
  });

  test("a word it does not know is refused", () => {
    expect(() => filled("<a>{NAME}{ODD}</a>", TESTERS, "0.1.0")).toThrow("ODD");
  });

  test("what would end an attribute is escaped", () => {
    const identity = { ...TESTERS, publisher: 'CN="A & B", <C>' };
    expect(filled('<a b="{PUBLISHER}"/>', identity, "0.1.0")).toBe(
      '<a b="CN=&quot;A &amp; B&quot;, &lt;C&gt;"/>',
    );
  });
});

describe("in a folder", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "mgd-package-"));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const put = (...path: string[]) => {
    const file = join(folder, ...path);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, path.join("/"));
    return file;
  };
  const read = (...path: string[]) => readFileSync(join(folder, ...path), "utf-8");

  test("a file that names the folder of whoever made the package is found, however it does", () => {
    const home = String.raw`C:\Users\Someone`;
    const found = [
      put("backslashes.exe"),
      put("slashes.pyc"),
      put("escaped.json"),
      put("wide.dll"),
      put("lower.txt"),
    ];
    const [backslashes = "", slashes = "", escapedOnes = "", wide = "", lower = ""] = found;
    writeFileSync(backslashes, Buffer.from(`\0\xff${home}\\.cargo\0`, "latin1"));
    writeFileSync(slashes, "C:/Users/Someone/project");
    writeFileSync(escapedOnes, JSON.stringify({ path: home }));
    writeFileSync(wide, Buffer.from(home, "utf16le"));
    writeFileSync(lower, home.toLowerCase());
    const clean = put("clean.txt");
    writeFileSync(clean, "C:/Users/Public and Someone else");
    expect(naming([...found, clean], home)).toEqual(found);
  });

  test("on GitHub's computers alone, a compiled module of a Python package may name the home", () => {
    const files = ["rpds.pyd", "rpds.dll", "rpds.pyc", "pyd"].map((name) => put(name));
    const named = (home: string) => {
      for (const file of files) writeFileSync(file, `${home}\\.cargo`);
      return naming(files, home);
    };
    expect(named(String.raw`C:\Users\runneradmin`)).toEqual(files.slice(1));
    expect(named(String.raw`C:\Users\Someone`)).toEqual(files);
  });

  test.each([
    String.raw`C:\Users\Chrétien`,
    String.raw`C:\Users\Élodie`,
    String.raw`C:\Users\山田`,
  ])("%s is found in each way a program writes such a name", (home) => {
    const written: [string, Buffer][] = [
      ["rust.exe", Buffer.from(`\0${home}\\.cargo`, "utf-8")],
      ["wide.dll", Buffer.from(home, "utf16le")],
      ["python.json", Buffer.from(ascii(JSON.stringify(home)))],
      ["address.json", Buffer.from(encodeURI(`file:///${home.replaceAll("\\", "/")}/x`))],
      ["posix.json", Buffer.from(ascii(JSON.stringify(home.replaceAll("\\", "/"))))],
      ["lower.txt", Buffer.from(home.toLowerCase(), "utf-8")],
      ["upper.txt", Buffer.from(home.toUpperCase(), "utf-8")],
    ];
    const files = written.map(([name, bytes]) => {
      const file = put(name);
      writeFileSync(file, bytes);
      return file;
    });
    const clean = put("clean.txt");
    writeFileSync(clean, String.raw`C:\Users\Chr C:\Users\Public`);
    expect(naming([...files, clean], home)).toEqual(files);
  });

  test.each([
    ["Chrétien", "Chr\xe9tien"],
    ["Lœtitia", "L\x9ctitia"],
    ["Šimon", "\x8aimon"],
    ["Loÿs", "LO\x9fS"],
    ["Weißmüller", "WEI\xdfM\xdcLLER"],
  ])("%s is found in the bytes of Windows' western code page", (name, bytes) => {
    const file = put("ansi.dll");
    writeFileSync(file, Buffer.from(`C:\\Users\\${bytes}`, "latin1"));
    expect(naming([file], `C:\\Users\\${name}`)).toEqual([file]);
  });

  /** An engine laid out in the folder, and what lays it out. */
  function laidOut() {
    for (const name of ["uv.lock", "programs.json", "pyproject.toml"]) put("engine", name);
    for (const name of ["engine-layout.ts", "engine-bundle.ts"]) put("scripts", name);
    put("engine", "runtime", "python", "python.exe");
    put("engine", "runtime", "pandoc", "pandoc.exe");
    return { engine: join(folder, "engine"), scripts: join(folder, "scripts") };
  }
  const changed = (...at: string[]) => writeFileSync(join(folder, ...at), "another");
  const python = ["engine", "runtime", "python"];
  const pandoc = ["engine", "runtime", "pandoc", "pandoc.exe"];

  // One test each: together they were too much for one on a busy computer.
  test.each<[string, () => void]>([
    ["a changed byte", () => writeFileSync(join(folder, ...pandoc), "runtime/pandoc/Pandoc.exe")],
    ["a lost file", () => rmSync(join(folder, ...pandoc))],
    ["a file more", () => put("engine", "runtime", "Lib", "other.py")],
    [
      "another name",
      () => renameSync(join(folder, ...python, "python.exe"), join(folder, ...python, "other.exe")),
    ],
    ["another engine", () => changed("engine", "uv.lock")],
    ["another program", () => changed("engine", "programs.json")],
    ["another Python asked for", () => changed("engine", "pyproject.toml")],
    ["another list of files to carry", () => changed("scripts", "engine-layout.ts")],
    ["another way to install", () => changed("scripts", "engine-bundle.ts")],
    ["no engine at all", () => rmSync(join(folder, "engine", "runtime"), { recursive: true })],
  ])(
    "an engine is packed only as it was laid out, and from the present pins: not with %s",
    (_, change) => {
      const { engine, scripts } = laidOut();
      expect(isWhole(engine, scripts)).toBe(false);
      markWhole(engine, scripts);
      expect(isWhole(engine, scripts)).toBe(true);
      change();
      expect(isWhole(engine, scripts)).toBe(false);
    },
  );

  test("an engine laid out again after a change is whole", () => {
    const { engine, scripts } = laidOut();
    markWhole(engine, scripts);
    changed("engine", "uv.lock");
    markWhole(engine, scripts);
    expect(isWhole(engine, scripts)).toBe(true);
  });

  test("an engine whose laying out is begun again is not whole", () => {
    const engine = join(folder, "engine");
    for (const pin of ["uv.lock", "programs.json", "pyproject.toml"]) put("engine", pin);
    put("engine", "runtime", "python", "python.exe");
    markWhole(engine);
    markUnfinished(engine);
    expect(isWhole(engine)).toBe(false);
  });

  test("a program that fails is said with the end of what it printed, and no more", () => {
    // More than Node keeps of a program's output unless it is told to.
    const lines = `Array.from({ length: 200000 }, (_, n) => "line " + n).join("\\n")`;
    const script = `process.stdout.write(${lines}, () => process.exit(3))`;
    const said = () => run(process.execPath, ["-e", script]);
    expect(said).toThrow(/ended with 3:\n(line \d+\n){29}line 199999$/);
    expect(run(process.execPath, ["-e", "process.stdout.write('all of it')"])).toBe("all of it");
    expect(() => run(join(folder, "absent.exe"), [])).toThrow("absent.exe");
  });

  test("the newest Windows SDK that has the tool is used, by its number", () => {
    put("10.0.9999.0", "x64", "makeappx.exe");
    const newest = put("10.0.22621.0", "x64", "makeappx.exe");
    put("10.0.26100.0", "x64", "other.exe");
    put("x64", "makeappx.exe");
    expect(newestTool(folder, "makeappx.exe")).toBe(newest);
    expect(newestTool(folder, "absent.exe")).toBeUndefined();
    expect(newestTool(join(folder, "none"), "makeappx.exe")).toBeUndefined();
  });

  test("Python is laid out as a virtual environment, without what others installed in it", () => {
    put("from", "python.exe");
    put("from", "python313.dll");
    put("from", "Lib", "os.py");
    put("from", "Lib", "site-packages", "other", "__init__.py");
    put("from", "Lib", "__pycache__", "os.cpython-313.pyc");
    put("from", "Scripts", "pip.exe");
    put("from", "Lib", "ensurepip", "_bundled", "pip.whl");
    put("from", "Lib", "venv", "scripts", "nt", "venvlauncher.exe");
    put("from", "include", "Python.h");
    copyPython(join(folder, "from"), join(folder, "engine"), "3.13");
    expect(read("engine", "python", "python.exe")).toBe("from/python.exe");
    expect(read("engine", "python", "Lib", "os.py")).toBe("from/Lib/os.py");
    expect(read("engine", LANDMARK)).toBe("include-system-site-packages = false\n");
    const left = ["Lib/site-packages", "Lib/__pycache__", "Lib/ensurepip", "Lib/venv"];
    for (const name of [...left, "Scripts", "include"]) {
      expect(() => read("engine", "python", name)).toThrow("ENOENT");
    }
    expect(() => copyPython(join(folder, "from"), join(folder, "other"), "3.14")).toThrow("3.14");
  });

  test("of poppler, what its three programs need is taken, and what is not there is said", () => {
    const programs = ["Library", "bin"];
    for (const name of POPPLER_FILES) put("poppler", ...programs, name);
    put("poppler", ...programs, "pdftocairo.exe");
    const data = put("poppler", "share", "poppler", "cMap", "Adobe-Japan1", "H");
    put("pandoc", "pandoc.exe");
    put("pandoc", "COPYRIGHT.txt");
    const from = { pandoc: join(folder, "pandoc"), poppler: join(folder, "poppler") };
    const taken = (...path: string[]) => read("engine", "poppler", ...path);
    copyPrograms(from, join(folder, "engine"));
    expect(read("engine", "pandoc", "pandoc.exe")).toBe("pandoc/pandoc.exe");
    expect(read("engine", "pandoc", "COPYRIGHT.txt")).toBe("pandoc/COPYRIGHT.txt");
    expect(taken(...programs, "pdftotext.exe")).toBe("poppler/Library/bin/pdftotext.exe");
    expect(taken("share", "poppler", "cMap", "Adobe-Japan1", "H")).toContain("Adobe-Japan1");
    expect(() => taken(...programs, "pdftocairo.exe")).toThrow("ENOENT");
    rmSync(join(data, "..", ".."), { recursive: true });
    expect(() => copyPrograms(from, join(folder, "again"))).toThrow("language data");
    rmSync(join(folder, "poppler", ...programs, "poppler.dll"));
    expect(() => copyPrograms(from, join(folder, "again"))).toThrow("poppler.dll");
  });
});

/** What Python's `json` writes: each character that is not ASCII by its number. */
function ascii(text: string): string {
  return text.replace(
    /[^\0-\x7f]/g,
    (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
