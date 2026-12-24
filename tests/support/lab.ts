// A paper whose review panel is read by a provider of its own: a stand-in on this computer, which
// remembers what it is sent and answers each call with a reading.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VARIABLE = "MANUSCRIPT_GUARD_DESKTOP_TEST_KEY";

const READING = JSON.stringify({
  verdict: "minor-revision",
  summary: "What was counted is not said.",
  rejection_tests: [{ test: "Nothing was counted.", holds: false, evidence: "It says so." }],
  findings: [{ severity: "minor", where: "Methods", finding: "Say what was counted." }],
});

export class Lab {
  readonly calls: { key: string | undefined; asked: string }[] = [];
  readonly address: string;
  readonly folder: string;
  readonly #server: Server;

  private constructor(server: Server) {
    this.#server = server;
    this.address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    this.folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    mkdirSync(join(this.folder, "manuscript"));
    this.write("We counted.");
    writeFileSync(
      join(this.folder, "paper.yaml"),
      `schema: manuscript-guard/paper/1
title: A paper
review:
  models: [lab/a-model]
  providers:
    lab: {base_url: "${this.address}", key_env: ${VARIABLE}}
`,
    );
  }

  static async open(): Promise<Lab> {
    const server = createServer((asked, answer) => {
      let read = "";
      asked.on("data", (more) => {
        read += more;
      });
      asked.on("end", () => {
        lab.calls.push({ key: asked.headers.authorization, asked: read });
        const message = { role: "assistant", content: READING };
        const choices = [{ message, finish_reason: "stop" }];
        answer.setHeader("Content-Type", "application/json");
        answer.end(JSON.stringify({ id: "a", model: "a-model", choices }));
      });
    });
    await new Promise<void>((listens) => server.listen(0, "127.0.0.1", listens));
    const lab = new Lab(server);
    return lab;
  }

  /** Puts another sentence in the paper. */
  write(sentence: string): void {
    writeFileSync(join(this.folder, "manuscript/main.md"), `# Methods\n\n${sentence}\n`);
  }

  close(): void {
    this.#server.close();
    this.#server.closeAllConnections();
    rmSync(this.folder, { recursive: true, force: true });
  }
}
