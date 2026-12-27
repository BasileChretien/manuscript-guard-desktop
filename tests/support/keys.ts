// The person's keys in a store of the tests' own, and what the engine says of a few providers.

import type { Place } from "../../src/engine/client.ts";
import { type Provider, placed, type Terms } from "../../src/engine/providers.ts";
import type { KeyShell, LastPage, Ollama } from "../../src/settings/providers.ts";

export class StandInKeys implements KeyShell {
  readonly kept = new Map<string, string>();
  /** What each call answers with an error, where it does. */
  readonly failures: Partial<Record<keyof KeyShell, unknown>> = {};
  found: Ollama | null = null;
  /** What a call waits for before it answers, where a test holds it. */
  readonly holds: Partial<Record<keyof KeyShell, Promise<unknown>>> = {};
  /** The sign-ins asked for, each to be ended by the test. */
  readonly signIns: { page: LastPage; made: () => void; failed: (why: unknown) => void }[] = [];
  readonly asked: string[] = [];

  async keep(place: Place, key: string): Promise<void> {
    await this.#ask("keep");
    this.kept.set(placed(place), key);
  }

  async held(places: readonly Place[]): Promise<boolean[]> {
    await this.#ask("held");
    return places.map((one) => this.kept.has(placed(one)));
  }

  async forget(place: Place): Promise<void> {
    await this.#ask("forget");
    this.kept.delete(placed(place));
  }

  signIn(page: LastPage): Promise<void> {
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    this.signIns.push({ page, made: resolve, failed: reject });
    return promise;
  }

  async stopSignIn(): Promise<void> {
    this.signIns.at(-1)?.failed({ code: "stopped", quoted: null });
  }

  async ollama(): Promise<Ollama | null> {
    const { found } = this;
    await this.#ask("ollama");
    return found;
  }

  async #ask(what: keyof KeyShell): Promise<void> {
    this.asked.push(what);
    await this.holds[what];
    if (this.failures[what] !== undefined) throw this.failures[what];
  }
}

const terms = (who: string, trains: Terms["trains"], mind: string | null = null): Terms => ({
  who,
  trains,
  trained: `what ${who} says of training`,
  kept: "for 30 days",
  nothing_kept: "on request",
  mind,
  pages: [{ title: `Terms of ${who}`, url: `https://${who.toLowerCase()}.example.org/terms` }],
  read: "2026-12-24",
});

const provider = (name: string, variable: string, base_url: string, of: Terms): Provider => ({
  name,
  builtin: true,
  host: new URL(base_url).host,
  base_url,
  key: { variable, state: "unset" },
  terms: of,
  terms_passed_on: null,
});

const MOONSHOT = "MOONSHOT_API_KEY";
const abroad = terms("Moonshot", "yes");

export const MISTRAL = provider(
  "mistral",
  "MISTRAL_API_KEY",
  "https://api.mistral.ai/v1",
  terms("Mistral", "depends", "Look at the switch before the first run."),
);

/** The terms of whoever Ollama passes a request on to. */
export const ELSEWHERE = terms("Elsewhere", "no");

export const PROVIDERS = {
  schema: "manuscript-guard/review-providers/2",
  tool_version: "9.9.9",
  project: null,
  models: [],
  providers: [
    MISTRAL,
    provider("moonshot", MOONSHOT, "https://api.moonshot.ai/v1", abroad),
    // The engine's second name for the same service.
    provider("kimi", MOONSHOT, "https://api.moonshot.ai/v1", abroad),
    provider("moonshot-cn", MOONSHOT, "https://api.moonshot.cn/v1", terms("Kimi", "yes")),
    provider(
      "openrouter",
      "OPENROUTER_API_KEY",
      "https://openrouter.ai/api/v1",
      terms("OpenRouter", "depends"),
    ),
    {
      ...provider("ollama", "", "http://localhost:11434/v1", {
        ...terms("Ollama", "no"),
        pages: [],
      }),
      key: null,
      terms_passed_on: ELSEWHERE,
    },
  ],
};
