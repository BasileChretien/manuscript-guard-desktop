// `npm run package`: builds the app, and makes the MSIX of it and of the engine laid out in
// engine/runtime. It is not signed: it is for testers, and docs/installer.md says how one installs
// it. With `-- --store` it is the one to send to the Store, under the names in packaging/store.json,
// and Windows installs it only once the Store has signed it.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import app from "../package.json" with { type: "json" };
import { filesUnder, isWhole, PACKAGES } from "./engine-layout.ts";
import {
  type Carried,
  cratesIn,
  haskellIn,
  licencesPage,
  npmIn,
  PROGRAMS,
  programsIn,
  pythonIn,
  sourceNotice,
  stale,
  unowned,
  usedBy,
  withoutManager,
} from "./licences.ts";
import { naming, run } from "./package-check.ts";
import { filled, identityOf, newestTool, TESTERS } from "./package-manifest.ts";
import { pinsOf } from "./programs.ts";
import { pageOf, unpublished } from "./published-source.ts";

const ROOT = join(import.meta.dirname, "..");
const PROGRAM = "manuscript-guard-desktop.exe";
const KITS = join(process.env["ProgramFiles(x86)"] ?? "", "Windows Kits", "10", "bin");
const LOGOS = ["StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png"];

const TAURI = join(ROOT, "node_modules", "@tauri-apps", "cli", "tauri.js");
const BUILT = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, "target"), "release", PROGRAM);
const RUNTIME = join(ROOT, "engine", "runtime");
const RELEASE = join(ROOT, "release");
const STORE = join(ROOT, "packaging", "store.json");
const forStore = process.argv.includes("--store");
const MSIX = join(
  RELEASE,
  `ManuscriptGuard-${app.version}-${forStore ? "store" : "testers"}-x64.msix`,
);

// A run that fails leaves no package, not even the one of the run before.
rmSync(MSIX, { force: true });
if (!isWhole(join(ROOT, "engine"))) {
  throw new Error(`${RUNTIME} is not the engine that is pinned: run \`npm run engine:bundle\``);
}
if (forStore && !existsSync(STORE)) {
  throw new Error(`the Store gives the app its names: docs/store.md says how ${STORE} is made`);
}
const pins = pinsOf(readFileSync(join(ROOT, "engine", "programs.json"), "utf-8"));
if (forStore) {
  const missing = await unpublished(pins);
  if (missing.length > 0) {
    throw new Error(
      `${pageOf(pins)} has to have ${missing.join(", ")} first: see docs/licences.md`,
    );
  }
}
const identity = forStore ? identityOf(readFileSync(STORE, "utf-8")) : TESTERS;
const makeappx = newestTool(KITS, "makeappx.exe");
if (!makeappx) throw new Error(`no Windows SDK in ${KITS} has makeappx.exe`);
const page = licencesOfAll();

// Rust writes in a program where each of its sources was.
const cargo = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const sources = [`${cargo}=/cargo`, `${ROOT}=/app`].map((one) => `--remap-path-prefix=${one}`);
const flags = { CARGO_ENCODED_RUSTFLAGS: sources.join("\x1f") };
run(process.execPath, [TAURI, "build", "--no-bundle"], { ...process.env, ...flags });

const scratch = mkdtempSync(join(tmpdir(), "mgd-package-"));
try {
  const manifest = join(scratch, "AppxManifest.xml");
  const template = readFileSync(join(ROOT, "packaging", "AppxManifest.xml"), "utf-8");
  writeFileSync(manifest, filled(template, identity, app.version));
  const icons = join(scratch, "icons");
  const drawing = join(ROOT, "src-tauri", "icons", "icon.svg");
  run(process.execPath, [TAURI, "icon", drawing, "--output", icons]);

  const licences = join(scratch, "licences.txt");
  writeFileSync(licences, page);

  const files: [from: string, to: string][] = [
    [manifest, "AppxManifest.xml"],
    [licences, "licences.txt"],
    [BUILT, PROGRAM],
    ...LOGOS.map((name): [string, string] => [join(icons, name), join("assets", name)]),
    ...filesUnder(RUNTIME).map((file): [string, string] => [
      file,
      join("engine", relative(RUNTIME, file)),
    ]),
  ];
  const personal = naming(
    files.map(([from]) => from),
    homedir(),
  );
  if (personal.length > 0) {
    throw new Error(`these name ${homedir()}, and go to anyone: ${personal.join(", ")}`);
  }
  const mapping = join(scratch, "files.txt");
  writeFileSync(mapping, `[Files]\n${files.map(([from, to]) => `"${from}" "${to}"`).join("\n")}\n`);
  // It is put in place once it is whole.
  const made = join(scratch, "made.msix");
  run(makeappx, ["pack", "/f", mapping, "/p", made]);
  mkdirSync(RELEASE, { recursive: true });
  copyFileSync(made, MSIX);

  const unpacked = files.reduce((sum, [from]) => sum + statSync(from).size, 0);
  const longest = Math.max(...files.map(([, to]) => to.length));
  console.log(MSIX);
  console.log(
    `${megabytes(statSync(MSIX).size)} to download, ${megabytes(unpacked)} installed, ` +
      `${files.length} files, the longest name ${longest} characters`,
  );
  if (!forStore) {
    console.log(`Give it to nobody before the source of its GPL programs is on ${pageOf(pins)}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

/** The licences of all that is packed. It throws where a library has no known owner. */
function licencesOfAll(): string {
  const listed = withoutManager();
  const files = filesUnder(RUNTIME).map((file) => relative(RUNTIME, file));
  const strange = unowned(files, [...listed, ...PROGRAMS]);
  if (strange.length > 0) throw new Error(`whose are ${strange.join(", ")}?`);

  const target = ["--filter-platform", "x86_64-pc-windows-msvc"];
  const crates = run("cargo", ["metadata", "--format-version", "1", "--locked", ...target]);
  const lock = readFileSync(join(ROOT, "package-lock.json"), "utf-8");
  const app: Carried = {
    name: "Manuscript Guard",
    licence: "MIT",
    texts: [readFileSync(join(ROOT, "LICENSE"), "utf-8")],
  };
  const packages = pythonIn(join(RUNTIME, PACKAGES));
  const old = stale(pins, packages);
  if (old.length > 0) {
    throw new Error(`carried.json was read for another ${old.join(", ")}: read it again`);
  }
  const page = licencesPage([
    app,
    ...programsIn(RUNTIME, pins),
    ...packages,
    ...listed,
    ...haskellIn(readFileSync(join(RUNTIME, "pandoc", "pandoc.exe"), "latin1")),
    ...cratesIn(JSON.parse(crates)),
    ...npmIn(usedBy(JSON.parse(lock)).map((folder) => join(ROOT, folder))),
  ]);
  return `${sourceNotice(pins)}\n\n\n${page}`;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}
