// `npm run engine:bundle`: lays out in engine/runtime the engine a release brings. Its programs are
// those engine/programs.json pins and its packages those uv.lock pins, each held to its hash. It does
// nothing where that is there already, to the byte, and neither a pin nor this has changed since.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  copyPrograms,
  copyPython,
  isWhole,
  markUnfinished,
  markWhole,
  PACKAGES,
} from "./engine-layout.ts";
import { archiveOf, type Program, pinsOf } from "./programs.ts";

const ENGINE = join(import.meta.dirname, "../engine");
const RUNTIME = join(ENGINE, "runtime");
/** Windows' own, which reads a zip too. Git brings another, which does not. */
const TAR = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");

if (isWhole(ENGINE)) {
  console.log(`${RUNTIME} is whole`);
} else {
  await layOut();
}

async function layOut(): Promise<void> {
  const project = readFileSync(join(ENGINE, "pyproject.toml"), "utf-8");
  const version = /^requires-python = ">=(\d+\.\d+),/m.exec(project)?.[1];
  if (!version) throw new Error("engine/pyproject.toml does not say which Python it is for");
  const pins = pinsOf(readFileSync(join(ENGINE, "programs.json"), "utf-8"));

  markUnfinished(ENGINE);
  rmSync(RUNTIME, { recursive: true, force: true });
  const scratch = mkdtempSync(join(tmpdir(), "mgd-bundle-"));
  try {
    copyPython(await unpacked(pins.python, scratch), RUNTIME, version);
    const pandoc = await unpacked(pins.pandoc, scratch);
    copyPrograms({ pandoc, poppler: await unpacked(pins.poppler, scratch) }, RUNTIME);
    install(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  markWhole(ENGINE);
}

async function unpacked(program: Program, scratch: string): Promise<string> {
  const archive = await archiveOf(program, join(ENGINE, "cache"));
  const to = join(scratch, program.sha256);
  mkdirSync(to);
  run(TAR, ["-xf", archive, "-C", to]);
  return join(to, program.folder);
}

function install(scratch: string): void {
  const python = join(RUNTIME, "python", "python.exe");
  const packages = join(RUNTIME, PACKAGES);
  // The packages uv.lock pins, each held to its hash, and none that would have to be built.
  const pinned = join(scratch, "requirements.txt");
  const exported = ["--locked", "--no-emit-project", "--no-header", "--no-annotate", "--quiet"];
  run("uv", ["export", "--project", ENGINE, ...exported, "--output-file", pinned]);
  const held = ["--require-hashes", "--no-deps", "--only-binary", ":all:"];
  const into = ["--python", python, "--target", packages];
  run("uv", ["pip", "install", ...into, ...held, "--requirements", pinned]);
  // The programs that start a package from a terminal hold the path of this computer.
  rmSync(join(packages, "bin"), { recursive: true, force: true });

  // The installed folder can be written by nobody, so what Python would keep there at its first
  // start is made here. It is not held to its source's date, which the package does not keep, and
  // names its files from the engine's folder, not from this computer's.
  const compiled = ["--invalidation-mode", "unchecked-hash", "-s", RUNTIME, "-q", "-j", "0"];
  run(python, ["-I", "-m", "compileall", ...compiled, join(RUNTIME, "python", "Lib"), packages]);

  run(python, ["-E", "-X", "utf8", "-P", "-m", "manuscript_guard", "--version"]);
}

function run(program: string, args: readonly string[]): void {
  execFileSync(program, args, { stdio: "inherit" });
}
