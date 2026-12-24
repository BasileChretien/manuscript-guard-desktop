// The licences of all the package carries: licences.txt, which `npm run package` puts in it.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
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

/** Python, pandoc and poppler. Their texts are where each one's project puts them in `runtime`. */
export const PROGRAMS: (Listed & { pin: keyof Pins })[] = [
  {
    pin: "python",
    name: "Python",
    licence: "PSF-2.0, and those of bzip2, Tcl, Tk and Microsoft's runtime library",
    source: "https://github.com/astral-sh/python-build-standalone",
    // Microsoft's runtime library is beside poppler too, under the terms Python's text gives.
    files: [
      ...["python.exe", "pythonw.exe", "python3.dll", "python313.dll", "tcl86t.dll", "tk86t.dll"],
      ...["tcldde14.dll", "tclreg13.dll", "venvlauncher.exe", "venvwlauncher.exe"],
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
  },
  {
    pin: "poppler",
    name: "poppler",
    licence: "GPL-2.0-or-later",
    source: "https://poppler.freedesktop.org",
    files: ["pdftotext.exe", "pdfinfo.exe", "pdftoppm.exe", "poppler.dll"],
    texts: ["COPYING", "COPYING.adobe", "COPYING.gpl2"].map(
      (name) => `poppler/share/poppler/${name}`,
    ),
  },
];

export function programsIn(runtime: string, pins: Pins): Carried[] {
  return PROGRAMS.map(({ pin, name, licence, source, texts }) => ({
    name,
    version: pins[pin].version,
    licence,
    source,
    texts: texts.map((text) => readFileSync(join(runtime, text), "utf-8")),
  }));
}

/** The libraries inside Python and beside poppler, and Rust's own: no package manager lists them. */
export function withoutManager(): Listed[] {
  const listed: Listed[] = JSON.parse(readFileSync(join(TEXTS, "carried.json"), "utf-8"));
  return listed.map((one) => ({
    ...one,
    texts: one.texts.map((text) => readFileSync(join(TEXTS, text), "utf-8")),
  }));
}

/** Those of `files` that are programs or libraries of Windows, and that nothing listed brings. */
export function unowned(files: readonly string[], listed: readonly Listed[]): string[] {
  const owned = new Set(listed.flatMap((one) => one.files.map((file) => file.toLowerCase())));
  return files.filter((file) => {
    const name = file.replace(/^.*[\\/]/, "").toLowerCase();
    return /\.(dll|exe)$/.test(name) && !owned.has(name);
  });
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
    const name = said("Name") ?? record;
    return {
      name,
      version: said("Version"),
      licence:
        said("License-Expression") ?? said("License") ?? said("Classifier: License :: .*:") ?? "",
      texts: textsOf(name, join(folder, record)),
    };
  });
}

/** The licences a package brings in its folder, or else the one kept for it in `TEXTS`. */
function textsOf(name: string, folder: string): string[] {
  const brought = readdirSync(folder)
    // An .spdx file names a licence, and does not give its text.
    .filter((file) => /^(un)?licen[cs]|^copying|^copyright|^notice/i.test(file))
    .filter((file) => !file.endsWith(".spdx"))
    .flatMap((file) => textsAt(join(folder, file)));
  if (brought.length > 0) return brought;
  const kept = `${name.replace("@", "").replace("/", "-")}.txt`;
  return readdirSync(TEXTS).includes(kept) ? textsAt(join(TEXTS, kept)) : [];
}

function textsAt(place: string): string[] {
  if (!statSync(place).isDirectory()) return [readFileSync(place, "utf-8")];
  return readdirSync(place).flatMap((name) => textsAt(join(place, name)));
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

function title({ name, version }: Carried): string {
  return version ? `${name} ${version}` : name;
}

function plain(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}
