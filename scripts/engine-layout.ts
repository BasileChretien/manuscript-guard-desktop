// The folder of the engine the app brings: its Python, its packages, and the programs it starts.
// docs/design-0.1.md, "How the engine is bundled", says why it is laid out so.

import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/** Beside Python's folder, it makes a virtual environment of the folder they are in. */
export const LANDMARK = "pyvenv.cfg";
/** Where that Python finds its packages. */
export const PACKAGES = join("Lib", "site-packages");

/** Of Python: what installs packages or builds programs with it, and what was installed in it. */
const NOT_TAKEN = ["Scripts", "include", "libs", PACKAGES];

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
  copyNamed(from.pandoc, ["pandoc.exe"], join(engine, "pandoc"));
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

/** Beside `runtime`, and in no package: it says that the engine there is whole, and from which
 * uv.lock. */
const WHOLE = "runtime.whole";

/** To be called before anything of `runtime` is touched. */
export function markUnfinished(engine: string): void {
  rmSync(join(engine, WHOLE), { force: true });
}

/** To be called once all of `runtime` is there and has been seen to start. */
export function markWhole(engine: string): void {
  writeFileSync(join(engine, WHOLE), pinned(engine));
}

/** Throws where `runtime` was not laid out to its end, or holds another release of the engine than
 * uv.lock pins now. */
export function checkWhole(engine: string): void {
  const mark = join(engine, WHOLE);
  const there = existsSync(mark) && existsSync(join(engine, "runtime", "python", "python.exe"));
  if (there && readFileSync(mark, "utf-8") === pinned(engine)) return;
  throw new Error(`${engine} holds no whole engine of its pins: run \`npm run engine:bundle\``);
}

function pinned(engine: string): string {
  return createHash("sha256")
    .update(readFileSync(join(engine, "uv.lock")))
    .digest("hex");
}
