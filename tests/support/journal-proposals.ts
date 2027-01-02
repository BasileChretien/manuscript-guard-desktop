// What models propose of a journal's rules, in the shape of the engine's schema `journal-rules` at 0.2.584,
// and what one would be sent for that, in the shape of `journal-sending`.

import { Providers } from "../../src/settings/providers.ts";
import { PAGE, place } from "./journal.ts";
import { ELSEWHERE, MISTRAL as PROVIDER, PROVIDERS, StandInKeys } from "./keys.ts";

export const ANSWER = "profiles/journals/readings/a-journal/2027-01-02.mistral-large-latest.yaml";
export const MODEL = "mistral/large-latest";

/** What a model answered, as the engine keeps it. */
export const reading = (more: object = {}) => ({
  ...{ path: ANSWER, why_unread: null, reader: MODEL, read_on: "2027-01-02" },
  ...{ article_type: "Original research", old: false, proposals: 2, refused: [] },
  ...more,
});

export const proposal = (value: unknown, quote: string, more: object = {}) => ({
  ...{ value, sha256: "e".repeat(64), quote, left_out: [] },
  ...{ places: [place(quote, 12)], times: 1, readings: [ANSWER] },
  ...more,
});

export const FEWER = proposal(250, "The abstract has no more than 250 words.");
export const TABLES = proposal(4, "Papers have at most 4 tables.", { sha256: "f".repeat(64) });
export const LETTER = proposal("a letter of one page", "Enclose a letter of one page.", {
  sha256: "9".repeat(64),
});

/** What would be sent, as the engine says it. */
export const PAGES_SENDING = {
  schema: "manuscript-guard/journal-sending/1",
  ...{ tool_version: "9.9.9", project: "C:/papers/論文", journal: "a-journal" },
  ...{ article_type: "Original research", model: MODEL },
  pages: [{ path: PAGE, sha256: "b".repeat(64), bytes: 31_000 }],
  sends: { what: ["the text of the journal's stored pages"], not_sent: ["the manuscript"] },
  to: {
    ...{ provider: "mistral", builtin: true, host: PROVIDER.host, base_url: PROVIDER.base_url },
    ...{ goes: "third-party", where: "at the provider's servers" },
    ...{ key: PROVIDER.key, terms: PROVIDER.terms },
  },
  size: { bytes: 36_400, tokens: 9_100 },
  reply: { cap_tokens: 16_000, wait_seconds: 600, said: ["An answer has at most 16,000 tokens."] },
  request: { sha256: "1".repeat(64), file: "build/a.json", as_text: "build/journal/as-text.txt" },
  ...{ on_file: null, custodian: false, stops: [], fingerprint: "2".repeat(64) },
};
/** The same to a model of Ollama's: on this computer, or where the engine could not learn that. */
export const TO_OLLAMA = {
  ...{ provider: "ollama", builtin: true, host: "localhost:11434" },
  ...{ base_url: "http://localhost:11434/v1", key: null },
  ...{ goes: "this-machine", where: "on this computer", terms: null },
};
export const NOBODY_KNOWS = {
  ...{ ...TO_OLLAMA, goes: "not-known", terms: ELSEWHERE },
  where: "where the model runs could not be learnt",
};

/** The key of that provider, which Windows has where a test says so. */
export const KEY = { variable: "MISTRAL_API_KEY", address: PROVIDER.base_url };

/** The providers, with a key for that one or with none, and a list of the paper's models to read. */
export function providersWith({ key = true } = {}) {
  const keys = new StandInKeys();
  if (key) keys.kept.set(`${KEY.variable} ${KEY.address}`, "invented");
  const run = () => ({ ended: new Promise<never>(() => {}), stop: () => {} });
  return { keys, providers: new Providers({ run }, keys) };
}

/** What the engine says of the paper's own models. */
export const LISTED = {
  ...PROVIDERS,
  project: "C:/papers/論文",
  models: [
    {
      ...{ reader: MODEL, provider: "mistral", model: "large-latest", goes: "third-party" },
      ...{ where: "at the provider's servers", terms: PROVIDER.terms },
    },
  ],
};
