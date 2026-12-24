// The licences of all the package carries: licences.txt, which `npm run package` puts in it.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { filesUnder } from "./engine-layout.ts";
import type { Pins } from "./programs.ts";

/** The texts that what is carried does not bring itself, each read from its own project. */
export const TEXTS = join(import.meta.dirname, "..", "packaging", "licences");

export interface Carried {
  name: string;
  version?: string | undefined;
  licence: string;
  source?: string | undefined;
  texts: string[];
}
/** What brings programs or libraries of Windows, by their names. */
export interface Listed extends Carried {
  files: string[];
}

interface Program extends Listed {
  pin: keyof Pins;
  /** The names of more texts, in `TEXTS`. */
  kept?: string[];
}

/** What the pins bring. Its texts are where each one's project puts them in `runtime`. */
export const PROGRAMS: Program[] = [
  {
    pin: "python",
    name: "Python",
    licence: "PSF-2.0, and those of bzip2, Tcl, Tk and Microsoft's runtime library",
    source: "https://github.com/astral-sh/python-build-standalone",
    // Microsoft's runtime library is beside poppler too, under the terms Python's text gives.
    files: [
      ...["python.exe", "pythonw.exe", "python3.dll", "python313.dll", "tcl86t.dll", "tk86t.dll"],
      ...["tcldde14.dll", "tclreg13.dll"],
      ...["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll"],
    ],
    texts: ["python/LICENSE.txt"],
  },
  {
    pin: "pandoc",
    name: "pandoc",
    licence: "GPL-2.0-or-later",
    source: "https://github.com/jgm/pandoc",
    files: ["pandoc.exe"],
    texts: ["pandoc/COPYRIGHT.txt", "poppler/share/poppler/COPYING.gpl2"],
    // The version that lets the source of its libraries be where others keep it.
    kept: ["gpl-3.txt"],
  },
  {
    pin: "poppler",
    name: "poppler",
    // It is made from Xpdf, which its author puts under these two versions and no later one.
    licence: "GPL-2.0-only OR GPL-3.0-only",
    source: "https://poppler.freedesktop.org",
    files: ["pdftotext.exe", "pdfinfo.exe", "pdftoppm.exe", "poppler.dll"],
    texts: ["poppler/share/poppler/COPYING.gpl2"],
    kept: ["gpl-3.txt"],
  },
  {
    pin: "poppler",
    name: "poppler-data",
    version: "0.4.12",
    licence: "Adobe's terms for the cMap files, GPL-2.0-only OR GPL-3.0-only for the others",
    source: "https://poppler.freedesktop.org",
    files: [],
    texts: ["COPYING", "COPYING.adobe", "COPYING.gpl2"].map(
      (name) => `poppler/share/poppler/${name}`,
    ),
    kept: ["gpl-3.txt"],
  },
];

export function programsIn(runtime: string, pins: Pins): Carried[] {
  return PROGRAMS.map(({ pin, name, version, licence, source, texts, kept = [] }) => ({
    name,
    version: version ?? pins[pin].version,
    licence,
    source,
    texts: [...texts.map((text) => join(runtime, text)), ...kept.map((text) => join(TEXTS, text))]
      // Each has to be there.
      .map((text) => readFileSync(text, "utf-8")),
  }));
}

/** `carried.json`: what no package manager lists, and where it was found: in which programs, by the
 * SHA-256 of their pins, and in which Python packages, by their versions. */
interface Found {
  readFor: { programs: Record<keyof Pins, string>; packages: Record<string, string> };
  listed: Listed[];
}

function found(): Found {
  return JSON.parse(readFileSync(join(TEXTS, "carried.json"), "utf-8"));
}

/** The libraries inside the programs and inside the compiled Python packages, and Rust's own. */
export function withoutManager(): Listed[] {
  return found().listed.map((one) => ({
    ...one,
    texts: one.texts.map((text) => readFileSync(join(TEXTS, text), "utf-8")),
  }));
}

/** What `withoutManager` was read for, and is not what is carried: what is inside another build or
 * another version has to be looked up again. */
export function stale(
  pins: Pins,
  packages: readonly Pick<Carried, "name" | "version">[],
): string[] {
  const { readFor } = found();
  const programs = (["python", "pandoc", "poppler"] as const).filter(
    (pin) => pins[pin].sha256 !== readFor.programs[pin],
  );
  const has = new Set(packages.map((one) => title(one).toLowerCase()));
  const releases = Object.entries(readFor.packages).map(([name, version]) => `${name} ${version}`);
  return [...programs, ...releases.filter((release) => !has.has(release.toLowerCase()))];
}

/** Those of `files`, named from the engine's folder, that hold compiled code nothing listed brings.
 * Python's own modules are its own: `withoutManager` has the libraries inside them. */
export function unowned(files: readonly string[], listed: readonly Listed[]): string[] {
  const owned = new Set(listed.flatMap((one) => one.files.map((file) => file.toLowerCase())));
  return files.filter((file) => {
    const name = file.replace(/^.*[\\/]/, "").toLowerCase();
    const compiled = /\.(dll|exe)$/.test(name) || /^(?!python[\\/]).*\.pyd$/i.test(file);
    return compiled && !owned.has(name);
  });
}

/** A Haskell library as a program names it: between two zeros, and with the end of a long name or
 * version cut and marked `_`. What follows the version is a mark of the build. */
const HASKELL =
  /\0([a-z][a-z0-9]*(?:-[a-z0-9]*[a-z][a-z0-9]*)*(?:-?_)?)-(\d+(?:\.\d+)+_?)(?:-([a-z0-9-]+))?(?=\0)/gi;

/** pandoc.exe need not name one that has a `twin`, if it names the twin, at the same version. */
type Library = Carried & { version: string; twin?: string };

/** The Haskell libraries inside pandoc, each read from Hackage. Throws unless `program`, the bytes of
 * pandoc.exe as Latin-1, names each one that is listed, or its twin, and no other. */
export function haskellIn(program: string): Carried[] {
  const listed: Library[] = JSON.parse(readFileSync(join(TEXTS, "pandoc.json"), "utf-8"));
  // Several names can be cut to the same letters: the marks of their builds tell them apart.
  const named = new Map<string, Set<string>>();
  for (const [, name = "", version = "", build = ""] of program.matchAll(HASKELL)) {
    if (/^pandoc(-cli|-server|-lua-engine)?$/.test(name)) continue;
    const key = `${name}-${version}`;
    named.set(key, new Set([...(named.get(key) ?? []), build]));
  }
  if (named.size === 0) throw new Error("pandoc.exe names no library: is it read rightly?");

  const matches = [...named].map(([key, builds]) => ({
    key,
    libraries: listed.filter((one) => isNamed(one, key)),
    needed: key.includes("_-") ? builds.size : 1,
  }));
  const strange = matches.filter(({ libraries, needed }) => libraries.length !== needed);
  const seen = new Set(matches.flatMap(({ libraries }) => libraries));
  const gone = listed.filter(({ name, twin, version }) => {
    return ![...seen].some((one) => [name, twin].includes(one.name) && one.version === version);
  });
  if (strange.length > 0) {
    const counts = strange.map((one) => `${one.key} (${one.libraries.length} for ${one.needed})`);
    throw new Error(`pandoc.json lists too few or too many of ${counts.join(", ")}`);
  }
  if (gone.length > 0) {
    throw new Error(
      `pandoc.exe does not name ${gone.map(title).join(", ")}, listed in pandoc.json`,
    );
  }
  return listed.map((one) => ({
    ...one,
    source: `https://hackage.haskell.org/package/${one.name}-${one.version}`,
  }));
}

/** Whether `key` is this library's. Only a name of more than 14 letters or a version of more than 8 is
 * cut in it. */
function isNamed({ name, version }: Library, key: string): boolean {
  const [, said = "", at = ""] = /^(.*)-([\d.]+_?)$/.exec(key) ?? [];
  const is = (part: string, whole: string, most: number) =>
    part.endsWith("_")
      ? whole.length > most && whole.startsWith(part.slice(0, -1))
      : part === whole;
  return is(said, name, 14) && is(at, version, 8);
}

/** What is read of `cargo metadata`. */
export interface Crates {
  packages: {
    id: string;
    name: string;
    version: string;
    license: string | null;
    repository: string | null;
    source: string | null;
    manifest_path: string;
  }[];
  workspace_members: string[];
  resolve: {
    nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[];
  };
}

/** The crates the app is made of: not its own, nor those that only build or test it. */
export function cratesIn({ packages, workspace_members, resolve }: Crates): Carried[] {
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node.deps]));
  const reached = new Set(workspace_members);
  // A set gives what is added to it while it is gone through.
  for (const id of reached) {
    for (const { pkg, dep_kinds } of nodes.get(id) ?? []) {
      if (dep_kinds.some(({ kind }) => kind === null)) reached.add(pkg);
    }
  }
  return packages
    .filter(({ id, source }) => reached.has(id) && source !== null)
    .map((one) => ({
      name: one.name,
      version: one.version,
      licence: one.license ?? "",
      source: one.repository ?? undefined,
      texts: textsOf(one.name, dirname(one.manifest_path)),
    }));
}

/** What is read of package-lock.json. */
export interface Lock {
  packages: Record<string, { dev?: boolean; devOptional?: boolean; optional?: boolean }>;
}

/** The folders of the npm packages the window is made of: not those that only build it, nor those
 * for one kind of computer, which hold a program and no part of a window. */
export function usedBy({ packages }: Lock): string[] {
  return Object.entries(packages)
    .filter(([folder, { dev, devOptional, optional }]) => {
      return folder !== "" && !dev && !devOptional && !optional;
    })
    .map(([folder]) => folder);
}

/** The npm packages in `folders`. */
export function npmIn(folders: readonly string[]): Carried[] {
  return folders.map((folder) => {
    const said = JSON.parse(readFileSync(join(folder, "package.json"), "utf-8"));
    const { name, version, license } = said;
    return { name, version, licence: license, texts: textsOf(name, folder) };
  });
}

/** The Python packages installed in `folder`. */
export function pythonIn(folder: string): Carried[] {
  const records = readdirSync(folder).filter((name) => name.endsWith(".dist-info"));
  return records.map((record) => {
    const [head = ""] = readFileSync(join(folder, record, "METADATA"), "utf-8").split(/\r?\n\r?\n/);
    const said = (field: string) => new RegExp(`^${field}: (.*)$`, "m").exec(head)?.[1]?.trim();
    const own =
      said("License-Expression") ?? said("License") ?? said("Classifier: License :: .*:") ?? "";
    // Each line is a file, its hash and its size.
    const recorded = readFileSync(join(folder, record, "RECORD"), "utf-8").split(/\r?\n/);
    const texts = recorded.map((line) => line.replace(/,[^,]*,[^,]*$/, "")).filter(isLicence);
    const more = texts.some((file) => !file.startsWith(record));
    return {
      name: said("Name") ?? record,
      version: said("Version"),
      licence: own && more ? `${own}, and those of what it carries` : own,
      texts: texts.map((file) => readFileSync(join(folder, file), "utf-8")),
    };
  });
}

/** The package's own licences, at the top of its folder or else kept for it in `TEXTS`, then those of
 * what it carries deeper. None when its own is nowhere: another's does not stand for it. */
function textsOf(name: string, folder: string): string[] {
  const brought = filesUnder(folder)
    .map((file) => relative(folder, file))
    .filter(isLicence)
    .toSorted();
  const texts = brought.map((file) => readFileSync(join(folder, file), "utf-8"));
  if (brought.some((file) => isLicence(file.replace(/[\\/].*$/, "")))) return texts;
  const kept = `${name.replace("@", "").replace("/", "-")}.txt`;
  if (!readdirSync(TEXTS).includes(kept)) return [];
  return [readFileSync(join(TEXTS, kept), "utf-8"), ...texts];
}

/** Whether a package's file is the text of a licence, by its name or its folder's. Code is not, nor
 * is an .spdx file, which only names one; nor is what another package brought. */
function isLicence(file: string): boolean {
  const text = !/\.(spdx|json|toml|ya?ml|xml|pyc?|pyi|rs|c|h|[cm]?[jt]sx?|map)$/i.test(file);
  const named = /(^|[^a-z])((un)?licen[cs]es?|copying|copyright|notices?)([^a-z]|$)/i.test(file);
  return text && named && !/(^|[\\/])node_modules[\\/]/.test(file);
}

const RELEASES = "https://github.com/BasileChretien/manuscript-guard-desktop/releases";

/** Where the source of the programs under the GPL is: beside each release, and where it is from. */
export function sourceNotice({ pandoc, poppler }: Pins): string {
  const lines = [pandoc, poppler].flatMap(({ source = [] }) =>
    source.map(({ name, url }) => `${name}\n    ${url}`),
  );
  return [
    "Manuscript Guard runs pandoc and poppler, two programs under the GNU General Public License.",
    "You may have their exact source, change it and pass it on. It is published with each release:",
    "",
    `    ${RELEASES}`,
    "",
    "in these files, each first published at the address below it:",
    "",
    ...lines,
    "",
    "pandoc is made of Haskell libraries and of GMP, which are in the list below. The exact source of",
    "each is at the address below its name: on Hackage, or in the source of the compiler, GHC.",
  ].join("\n");
}

const LINE = "=".repeat(80);

/** What is carried and by whose leave, then each text once. Throws when that is not all known. */
export function licencesPage(carried: readonly Carried[]): string {
  const without = carried.filter(
    ({ licence, texts }) => !licence || !texts.some((text) => text.trim()),
  );
  if (without.length > 0) {
    throw new Error(`no licence, or no text of it, for ${without.map(title).join(", ")}`);
  }
  const sorted = carried.toSorted((a, b) => a.name.localeCompare(b.name, "en"));
  const list = sorted.map((one) => {
    const source = one.source ? `\n    ${one.source}` : "";
    return `${title(one)}: ${one.licence}${source}`;
  });
  const holders = new Map<string, string[]>();
  for (const one of sorted) {
    for (const text of new Set(one.texts.map(plain))) {
      if (text) holders.set(text, [...(holders.get(text) ?? []), title(one)]);
    }
  }
  const texts = [...holders].map(
    ([text, names]) => `${LINE}\n${names.join(", ")}\n${LINE}\n\n${text}`,
  );
  return `${[list.join("\n"), ...texts].join("\n\n\n")}\n`;
}

function title({ name, version }: Pick<Carried, "name" | "version">): string {
  return version ? `${name} ${version}` : name;
}

function plain(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}
