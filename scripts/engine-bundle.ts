// `npm run engine:bundle -- --python <folder> --pandoc <folder> --poppler <folder>`: lays out in
// engine/runtime the engine a release brings, from programs that are on this computer.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { copyPrograms, copyPython, markUnfinished, markWhole, PACKAGES } from "./engine-layout.ts";

const ENGINE = join(import.meta.dirname, "../engine");
const RUNTIME = join(ENGINE, "runtime");

const folder = { type: "string" } as const;
const { values } = parseArgs({ options: { python: folder, pandoc: folder, poppler: folder } });
const { python: from, pandoc, poppler } = values;
if (!from || !pandoc || !poppler) {
  throw new Error("name three folders: --python, --pandoc and --poppler");
}

const project = readFileSync(join(ENGINE, "pyproject.toml"), "utf-8");
const version = /^requires-python = ">=(\d+\.\d+),/m.exec(project)?.[1];
if (!version) throw new Error("engine/pyproject.toml does not say which Python it is for");

markUnfinished(ENGINE);
rmSync(RUNTIME, { recursive: true, force: true });
copyPython(from, RUNTIME, version);
copyPrograms({ pandoc, poppler }, RUNTIME);

const python = join(RUNTIME, "python", "python.exe");
const packages = join(RUNTIME, PACKAGES);
const scratch = mkdtempSync(join(tmpdir(), "mgd-bundle-"));
try {
  // The packages uv.lock pins, each held to its hash, and none that would have to be built.
  const pinned = join(scratch, "requirements.txt");
  const exported = ["--locked", "--no-emit-project", "--no-header", "--no-annotate", "--quiet"];
  run("uv", ["export", "--project", ENGINE, ...exported, "--output-file", pinned]);
  const held = ["--require-hashes", "--no-deps", "--only-binary", ":all:"];
  const into = ["--python", python, "--target", packages];
  run("uv", ["pip", "install", ...into, ...held, "--requirements", pinned]);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
// The programs that start a package from a terminal hold the path of this computer.
rmSync(join(packages, "bin"), { recursive: true, force: true });

// The installed folder can be written by nobody, so what Python would keep there at its first start
// is made here. It is not held to its source's date, which the package does not keep, and names its
// files from the engine's folder, not from this computer's.
const compiled = ["--invalidation-mode", "unchecked-hash", "-s", RUNTIME, "-q", "-j", "0"];
run(python, ["-I", "-m", "compileall", ...compiled, join(RUNTIME, "python", "Lib"), packages]);

run(python, ["-E", "-X", "utf8", "-P", "-m", "manuscript_guard", "--version"]);
markWhole(ENGINE);

function run(program: string, args: readonly string[]): void {
  execFileSync(program, args, { stdio: "inherit" });
}
