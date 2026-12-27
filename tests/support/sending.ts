// What the engine says a panel would send for its own small example, shortened, with a provider it
// knows, one on this computer that passes calls on, and one the paper adds.

import type { Sending } from "../../src/engine/sending.ts";
import { ELSEWHERE, MISTRAL } from "./keys.ts";

export const SENDING: Sending & { schema: string } = {
  schema: "manuscript-guard/review-sending/2",
  project: "C:\\papers\\論文",
  design: false,
  round: 2,
  panel: { path: "review/panel-2.yaml", exists: false },
  reviewers: [
    { id: "statistics", role: "Statistician" },
    { id: "adversarial", role: "Reviewer looking for the reason to reject" },
  ],
  models: ["mistral/large", "ollama/gpt-oss:cloud", "lab/a-model"],
  one_each: false,
  already_filed: 1,
  left_out: [{ reviewer: "statistics", reader: "lab/a-model" }],
  waiting: [{ reviewer: "adversarial", reader: "A colleague" }],
  sends: {
    files: [
      { name: "profiles/journals/demo-journal.yaml", note: "" },
      { name: "manuscript/main.md", note: "as the build prints it" },
    ],
    from_paper: "title, keywords, target journal",
    from_panel: "the reviewer's own role, remit and reason",
    bindings_without_value: 1,
    not_sent: ["authors.yaml", "results/"],
  },
  to: [
    {
      provider: "mistral",
      builtin: true,
      host: "api.mistral.ai",
      base_url: MISTRAL.base_url,
      goes: "third-party",
      where: "a third party",
      calls: 2,
      bytes: 60_243,
      key: MISTRAL.key,
      terms: MISTRAL.terms,
    },
    {
      provider: "ollama",
      builtin: true,
      host: "localhost:11434",
      base_url: "http://localhost:11434/v1",
      goes: "passed-on",
      where: "both leave this machine through Ollama's servers",
      calls: 2,
      bytes: 60_000,
      key: null,
      terms: ELSEWHERE,
    },
    {
      provider: "lab",
      builtin: false,
      host: "llm.example.org",
      base_url: "https://llm.example.org/v1",
      goes: "third-party",
      where: "a third party",
      calls: 1,
      bytes: 30_001,
      key: { variable: "LAB_KEY", state: "unset" },
      terms: null,
    },
  ],
  size: { calls: 5, largest_tokens: 7534, bytes: 150_244 },
  calls: [
    { reviewer: "statistics", reader: "mistral/large", goes: "third-party" },
    { reviewer: "adversarial", reader: "mistral/large", goes: "third-party" },
    { reviewer: "statistics", reader: "ollama/gpt-oss:cloud", goes: "passed-on" },
    { reviewer: "adversarial", reader: "ollama/gpt-oss:cloud", goes: "passed-on" },
    { reviewer: "adversarial", reader: "lab/a-model", goes: "third-party" },
  ],
  as_text: "build/review/round-2/dry-run/as-text.txt",
  reply: { said: ["No cap is set on a reply.", "Each call is waited for up to 600 s."] },
  stops: [],
  fingerprint: "e1502bd427eb58e6",
};
