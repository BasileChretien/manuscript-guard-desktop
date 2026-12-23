import { once } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import launch from "../../engine/launch.json" with { type: "json" };
import { startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

// The second is what a person may have set for programs of their own.
test.each([undefined, "cp932"])(
  "what the engine logs before it runs is in UTF-8, with PYTHONIOENCODING %s",
  async (encoding) => {
    vi.stubEnv("PYTHONIOENCODING", encoding);
    // A module that is not there stands for an engine that cannot be loaded.
    const args = launch.args.map((one) => (one === "manuscript_guard" ? "論文" : one));
    const python = startPython(args);
    const said: Buffer[] = [];
    python.stderr.on("data", (piece: Buffer) => said.push(piece));
    await once(python, "close");
    expect(python.exitCode).toBe(1);
    expect(Buffer.concat(said).toString("utf-8")).toContain("No module named 論文");
  },
);

test("an engine that has ended by itself can still be stopped", async () => {
  const engine = startPinnedEngine();
  await engine.stop();
  await engine.stop();
});
