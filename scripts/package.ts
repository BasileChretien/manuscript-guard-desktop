// `npm run package`: builds the app, and makes the MSIX of it and of the engine laid out in
// engine/runtime. It is not signed: it is for testers, and docs/installer.md says how one installs
// it.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import app from "../package.json" with { type: "json" };
import { naming, run } from "./package-check.ts";
import { filled, newestTool, TESTERS } from "./package-manifest.ts";

const ROOT = join(import.meta.dirname, "..");
const PROGRAM = "manuscript-guard-desktop.exe";
const KITS = join(process.env["ProgramFiles(x86)"] ?? "", "Windows Kits", "10", "bin");
const LOGOS = ["StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png"];

const TAURI = join(ROOT, "node_modules", "@tauri-apps", "cli", "tauri.js");
const BUILT = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, "target"), "release", PROGRAM);
const RUNTIME = join(ROOT, "engine", "runtime");

if (!existsSync(join(RUNTIME, "python", "python.exe"))) {
  throw new Error(`${RUNTIME} has no engine: run \`npm run engine:bundle\` first`);
}
const makeappx = newestTool(KITS, "makeappx.exe");
if (!makeappx) throw new Error(`no Windows SDK in ${KITS} has makeappx.exe`);

// Rust writes in a program where each of its sources was.
const cargo = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const sources = [`${cargo}=/cargo`, `${ROOT}=/app`].map((one) => `--remap-path-prefix=${one}`);
const flags = { CARGO_ENCODED_RUSTFLAGS: sources.join("\x1f") };
run(process.execPath, [TAURI, "build", "--no-bundle"], { ...process.env, ...flags });

const release = join(ROOT, "release");
const msix = join(release, `ManuscriptGuard-${app.version}-testers-x64.msix`);
const scratch = mkdtempSync(join(tmpdir(), "mgd-package-"));
try {
  const manifest = join(scratch, "AppxManifest.xml");
  const template = readFileSync(join(ROOT, "packaging", "AppxManifest.xml"), "utf-8");
  writeFileSync(manifest, filled(template, TESTERS, app.version));
  const icons = join(scratch, "icons");
  const drawing = join(ROOT, "src-tauri", "icons", "icon.svg");
  run(process.execPath, [TAURI, "icon", drawing, "--output", icons]);

  const files: [from: string, to: string][] = [
    [manifest, "AppxManifest.xml"],
    [BUILT, PROGRAM],
    ...LOGOS.map((name): [string, string] => [join(icons, name), join("assets", name)]),
    ...under(RUNTIME).map((file): [string, string] => [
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
  // It is put in place once it is whole, so that a run that fails leaves none.
  const made = join(scratch, "made.msix");
  run(makeappx, ["pack", "/f", mapping, "/p", made]);
  mkdirSync(release, { recursive: true });
  copyFileSync(made, msix);

  const unpacked = files.reduce((sum, [from]) => sum + statSync(from).size, 0);
  const longest = Math.max(...files.map(([, to]) => to.length));
  console.log(msix);
  console.log(
    `${megabytes(statSync(msix).size)} to download, ${megabytes(unpacked)} installed, ` +
      `${files.length} files, the longest name ${longest} characters`,
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

function under(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name));
}

function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}
