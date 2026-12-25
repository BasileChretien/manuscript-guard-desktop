// The AI providers of a person: what the engine says of each, whether there is a key for it in
// Windows, OpenRouter's sign-in, and Ollama on this computer. The window gives the shell a key as it
// is typed, and learns of one only that it is there.

import type { EngineClient, Outcome, Place } from "../engine/client.ts";
import { asKeyFault, type Fault, type KeyFaultCode } from "../engine/fault.ts";
import { type Provider, placed, placeOf, providersOf } from "../engine/providers.ts";
import { Store } from "./store.ts";

export type KeyFault = Fault<KeyFaultCode>;

export interface OllamaModel {
  name: string;
  /** Where Ollama sends what it is asked, for a model that does not run on this computer. */
  elsewhere: string | null;
}

export interface Ollama {
  version: string;
  /** Null where it did not say. */
  models: OllamaModel[] | null;
}

/** What the page says on which OpenRouter's sign-in leaves the person's browser. */
export interface LastPage {
  title: string;
  done: string;
  refused: string;
}

/** What the shell does with keys (src-tauri/src/keys.rs, openrouter.rs and ollama.rs). */
export interface KeyShell {
  keep: (place: Place, key: string) => Promise<void>;
  held: (places: readonly Place[]) => Promise<boolean[]>;
  forget: (place: Place) => Promise<void>;
  /** Opens OpenRouter's page and waits for the person. The key it makes goes to Windows. */
  signIn: (page: LastPage) => Promise<void>;
  stopSignIn: () => Promise<void>;
  ollama: () => Promise<Ollama | null>;
}

/** Where the shell puts the key a sign-in makes. */
export const OPENROUTER: Place = {
  variable: "OPENROUTER_API_KEY",
  address: "https://openrouter.ai/api/v1",
};

export interface KeyState {
  /** Unknown until Windows has said it. */
  held?: boolean;
  /** Why Windows did not say it, the last time it was asked. */
  unsaid?: KeyFault | null;
  /** What went wrong with the last change or sign-in, until something else is asked. */
  fault?: KeyFault | null;
  changing?: boolean;
}

export type Listed =
  | { kind: "looking" }
  | { kind: "known"; providers: Provider[] }
  /** The engine gave no list. */
  | { kind: "failed"; outcome: Outcome };

export type Found =
  | { kind: "looking" }
  | { kind: "found"; ollama: Ollama | null }
  | { kind: "failed"; fault: KeyFault };

export interface ProvidersState {
  listed: Listed;
  ollama: Found;
  keys: Readonly<Record<string, KeyState>>;
  signingIn: boolean;
}

export class Providers extends Store<ProvidersState> {
  readonly #engine: Pick<EngineClient, "run">;
  readonly #shell: KeyShell;
  /** The list that is asked for, where one is: the engine runs one job at a time. */
  #listing: Promise<void> | undefined;
  /** How many times Ollama was looked for: an earlier look can end after a later one. */
  #looks = 0;

  constructor(engine: Pick<EngineClient, "run">, shell: KeyShell) {
    super({
      listed: { kind: "looking" },
      ollama: { kind: "looking" },
      keys: {},
      signingIn: false,
    });
    this.#engine = engine;
    this.#shell = shell;
  }

  /** Asks the engine for its providers, Windows for their keys and this computer for Ollama. What is
   * known already is shown until then. */
  readonly look = async (): Promise<void> => {
    this.#listing ??= this.#list().finally(() => {
      this.#listing = undefined;
    });
    await Promise.all([this.#listing, this.lookForOllama()]);
  };

  async #list(): Promise<void> {
    if (this.state.listed.kind === "failed") this.become({ listed: { kind: "looking" } });
    const values = { providers: true, json: true };
    const outcome = await this.#engine.run({ command: "review", values }, () => {}).ended;
    const providers = providersOf(outcome);
    if (providers === null) return this.become({ listed: { kind: "failed", outcome } });
    this.become({ listed: { kind: "known", providers } });
    await this.lookForKeys(providers.flatMap((one) => placeOf(one) ?? []));
  }

  /** Asks Windows whether there is a key at each place. */
  async lookForKeys(places: readonly Place[]): Promise<void> {
    try {
      const held = await this.#shell.held(places);
      for (const [at, place] of places.entries()) {
        this.#put(place, { held: held[at] === true, unsaid: null });
      }
    } catch (error) {
      for (const place of places) this.#put(place, { unsaid: asKeyFault(error) });
    }
  }

  readonly lookForOllama = async (): Promise<void> => {
    if (this.state.ollama.kind === "failed") this.become({ ollama: { kind: "looking" } });
    this.#looks += 1;
    const look = this.#looks;
    const ollama = await this.#shell.ollama().then(
      (found): Found => ({ kind: "found", ollama: found }),
      (error): Found => ({ kind: "failed", fault: asKeyFault(error) }),
    );
    if (look === this.#looks) this.become({ ollama });
  };

  /** What is known of the key at a place. */
  keyAt(place: Place): KeyState {
    return this.state.keys[placed(place)] ?? {};
  }

  /** Keeps what was typed, and answers whether Windows has it. */
  readonly keep = (place: Place, key: string): Promise<boolean> =>
    this.#change(place, true, () => this.#shell.keep(place, key));

  readonly forget = (place: Place): Promise<boolean> =>
    this.#change(place, false, () => this.#shell.forget(place));

  readonly signIn = async (page: LastPage): Promise<void> => {
    this.become({ signingIn: true });
    await this.#change(OPENROUTER, true, () => this.#shell.signIn(page));
    this.become({ signingIn: false });
  };

  readonly stopSignIn = (): void => void this.#shell.stopSignIn();

  /** Forgets what went wrong at a place. */
  readonly settle = (place: Place): void => this.#put(place, { fault: null });

  async #change(place: Place, held: boolean, change: () => Promise<void>): Promise<boolean> {
    this.#put(place, { changing: true, fault: null });
    try {
      await change();
      this.#put(place, { changing: false, held, unsaid: null });
      return true;
    } catch (error) {
      const fault = asKeyFault(error);
      if (fault.code === "not-changed") await this.lookForKeys([place]);
      // The person stopped it, and knows.
      this.#put(place, { changing: false, fault: fault.code === "stopped" ? null : fault });
      return false;
    }
  }

  #put(place: Place, change: KeyState): void {
    const key = placed(place);
    this.become({ keys: { ...this.state.keys, [key]: { ...this.state.keys[key], ...change } } });
  }
}
