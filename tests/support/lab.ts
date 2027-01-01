// A paper whose review panel is read by a provider of its own: a stand-in on this computer, which
// remembers what it is sent and answers each call with a reading.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const VARIABLE = "MANUSCRIPT_GUARD_DESKTOP_TEST_KEY";

const READING = {
  verdict: "minor-revision",
  summary: "What was counted is not said.",
  rejection_tests: [{ test: "Nothing was counted.", holds: false, evidence: "It says so." }],
  findings: [{ severity: "minor", where: "Methods", finding: "Say what was counted." }] as object[],
};

export class Lab {
  readonly calls: { key: string | undefined; asked: string }[] = [];
  /** The messages it answers with, in turn, before any reading. It never answers a null. */
  readonly replies: (object | null)[] = [];
  readonly address: string;
  readonly folder: string;
  readonly #server: Server;
  #models = ["lab/a-model"];
  #more = "";
  #reading = READING;

  private constructor(server: Server) {
    this.#server = server;
    this.address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    this.folder = mkdtempSync(join(tmpdir(), "manuscript-guard-desktop-論文-"));
    mkdirSync(join(this.folder, "manuscript"));
    this.write("We counted.");
    this.#settle();
  }

  #settle(): void {
    const names = new Set(this.#models.map((one) => one.split("/")[0]));
    // The engine has its own, on this computer.
    names.delete("ollama");
    const providers = [...names].map(
      (name) => `    ${name}: {base_url: "${this.address}", key_env: ${VARIABLE}}`,
    );
    const added = providers.length > 0 ? `  providers:\n${providers.join("\n")}\n` : "";
    const review = `review:\n  models: [${this.#models}]\n${added}`;
    const settings = `schema: manuscript-guard/paper/1\ntitle: A paper\n${review}${this.#more}`;
    writeFileSync(join(this.folder, "paper.yaml"), settings);
  }

  /** The paper names the service a second time, by another name. */
  twin(): void {
    this.#models = [...this.#models, "lab-too/another-model"];
    this.#settle();
  }

  /** Names the models that read the paper. */
  reads(...models: string[]): void {
    this.#models = models;
    this.#settle();
  }

  /** What the models find from now on. */
  finds(...findings: object[]): void {
    this.#reading = { ...READING, findings };
  }

  /** Adds a line to the paper's settings. */
  settings(line: string): void {
    this.#more = `${line}\n`;
    this.#settle();
  }

  /** Names who wrote the paper: given name, family name, and what else tells them from another. */
  authors(...all: { given: string; family: string; orcid?: string }[]): void {
    const one = ({ given, family, orcid }: (typeof all)[number]) =>
      `- {given: ${given}, family: ${family}, ${orcid ? `orcid: ${orcid}, ` : ""}affiliations: [uni]}`;
    const text = `schema: manuscript-guard/authors/1\naffiliations:\n- {id: uni, text: "A place", country: Japan}\nauthors:\n${all.map(one).join("\n")}\n`;
    writeFileSync(join(this.folder, "authors.yaml"), text);
  }

  /** Gives the first round one reviewer, with these readers, or with none named. */
  panel(...readers: string[]): void {
    mkdirSync(join(this.folder, "review"));
    const named = readers.length > 0 ? `, readers: [${readers}]` : "";
    const reviewer = `{id: statistics, role: Statistician, remit: The numbers., why: It counts.${named}}`;
    const text = `schema: manuscript-guard/panel/1\nround: 1\nopened_on: 2026-12-24\nblinded: false\nrationale: One is enough here.\nreviewers:\n- ${reviewer}\n`;
    writeFileSync(join(this.folder, "review/panel-1.yaml"), text);
  }

  static async open(): Promise<Lab> {
    const server = createServer((asked, answer) => {
      let read = "";
      asked.on("data", (more) => {
        read += more;
      });
      asked.on("end", () => {
        lab.calls.push({ key: asked.headers.authorization, asked: read });
        const next = lab.replies.shift();
        if (next === null) return;
        const message = next ?? { role: "assistant", content: JSON.stringify(lab.#reading) };
        const finish_reason = "tool_calls" in message ? "tool_calls" : "stop";
        const choices = [{ message, finish_reason }];
        answer.setHeader("Content-Type", "application/json");
        answer.end(JSON.stringify({ id: "a", model: "a-model", choices }));
      });
    });
    await new Promise<void>((listens) => server.listen(0, "127.0.0.1", listens));
    const lab = new Lab(server);
    return lab;
  }

  /** Puts another sentence in the paper, or in a further file of it. */
  write(sentence: string, file = "main.md"): void {
    writeFileSync(join(this.folder, "manuscript", file), `# Methods\n\n${sentence}\n`);
  }

  close(): void {
    this.#server.close();
    this.#server.closeAllConnections();
    rmSync(this.folder, { recursive: true, force: true });
  }
}
