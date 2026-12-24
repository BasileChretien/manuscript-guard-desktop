// The folder of the engine the app brings: its Python, its packages, and the programs it starts.
// docs/design-0.1.md, "How the engine is bundled", says why it is laid out so.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, sep } from "node:path";
import { digest } from "./programs.ts";

/** Beside Python's folder, it makes a virtual environment of the folder they are in. */
export const LANDMARK = "pyvenv.cfg";
/** Where that Python finds its packages. */
export const PACKAGES = join("Lib", "site-packages");

/** Of Python: what installs packages or builds programs with it, and what was installed in it. */
const NOT_TAKEN = [
  ...["Scripts", "include", "libs", PACKAGES],
  ...["ensurepip", "venv"].map((name) => join("Lib", name)),
];

/** `version` is the one the engine is pinned for, such as "3.13". */
export function copyPython(from: string, engine: string, version: string): void {
  const library = `python${version.replace(".", "")}.dll`;
  if (!existsSync(join(from, library))) throw new Error(`${from} is not Python ${version}`);
  cpSync(from, join(engine, "python"), {
    recursive: true,
    filter: (file) => {
      const inside = relative(from, file);
      return !NOT_TAKEN.includes(inside) && !inside.split(sep).includes("__pycache__");
    },
  });
  // It names no `home`, which would be a path of the computer it was made on.
  writeFileSync(join(engine, LANDMARK), "include-system-site-packages = false\n");
}

/** Where poppler's programs are in its folder, and where its language data is. poppler looks for the
 * second from the first, so both stay where they are. Without that data it reads not one word of a
 * PDF that names a font's Japanese, Chinese or Korean character map and does not carry it. */
export const POPPLER_PROGRAMS = join("Library", "bin");
export const POPPLER_DATA = join("share", "poppler");

/** The three programs of poppler the engine calls, and the libraries they load: read from the
 * programs' own import tables, in poppler 26.09.0 as oschwartz10612 packages it. */
export const POPPLER_FILES = [
  "pdftotext.exe",
  "pdfinfo.exe",
  "pdftoppm.exe",
  "poppler.dll",
  "Lerc.dll",
  "deflate.dll",
  "freetype.dll",
  "icudt78.dll",
  "icuuc78.dll",
  "jpeg8.dll",
  "lcms2.dll",
  "libcrypto-3-x64.dll",
  "libcurl.dll",
  "liblzma.dll",
  "libpng16.dll",
  "libssh2.dll",
  "msvcp140.dll",
  "openjp2.dll",
  "psl-5.dll",
  "tiff.dll",
  "vcruntime140.dll",
  "vcruntime140_1.dll",
  "zlib.dll",
  "zstd.dll",
] as const;

export interface Programs {
  /** The folder that has pandoc.exe. */
  pandoc: string;
  /** The folder poppler's release unpacks to. */
  poppler: string;
}

export function copyPrograms(from: Programs, engine: string): void {
  copyNamed(from.pandoc, ["pandoc.exe", "COPYRIGHT.txt"], join(engine, "pandoc"));
  const poppler = join(engine, "poppler");
  copyNamed(join(from.poppler, POPPLER_PROGRAMS), POPPLER_FILES, join(poppler, POPPLER_PROGRAMS));
  const data = join(from.poppler, POPPLER_DATA);
  if (!existsSync(join(data, "cMap"))) throw new Error(`${data} has no language data`);
  cpSync(data, join(poppler, POPPLER_DATA), { recursive: true });
}

function copyNamed(from: string, names: readonly string[], to: string): void {
  const absent = names.filter((name) => !existsSync(join(from, name)));
  if (absent.length > 0) throw new Error(`${from} has no ${absent.join(", ")}`);
  mkdirSync(to, { recursive: true });
  for (const name of names) cpSync(join(from, name), join(to, name));
}

/** Beside `runtime`, and in no package: the digest of all that is in it, and of what decides it. */
const WHOLE = "runtime.whole";
/** What says which releases are in `runtime`, */
const PINS = ["pyproject.toml", "uv.lock", "programs.json"];
/** and what says which of their files are, and how they are put there. */
const LAID_OUT_BY = ["engine-bundle.ts", "engine-layout.ts"];

/** To be called before anything of `runtime` is touched. */
export function markUnfinished(engine: string): void {
  rmSync(join(engine, WHOLE), { force: true });
}

/** To be called once all of `runtime` is there and has been seen to start. */
export function markWhole(engine: string, scripts = import.meta.dirname): void {
  writeFileSync(join(engine, WHOLE), state(engine, scripts));
}

/** Whether `runtime` is as it was when it was marked, to the byte, and so is what decides it. */
export function isWhole(engine: string, scripts = import.meta.dirname): boolean {
  const mark = join(engine, WHOLE);
  if (!existsSync(mark) || !existsSync(join(engine, "runtime"))) return false;
  return readFileSync(mark, "utf-8") === state(engine, scripts);
}

function state(engine: string, scripts: string): string {
  const files = [
    ...PINS.map((name) => join(engine, name)),
    ...LAID_OUT_BY.map((name) => join(scripts, name)),
    ...filesUnder(join(engine, "runtime")),
  ];
  const lines = files.map((file) => `${relative(engine, file)} ${digest(readFileSync(file))}`);
  return digest(Buffer.from(lines.sort().join("\n")));
}

export function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name));
}
