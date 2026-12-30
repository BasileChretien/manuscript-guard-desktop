// What the readers of a paper wrote, as the panel's page shows it. The engine reads the project's own
// files for it, sends nothing and writes nothing.

import { type EngineClient, waitsAfter } from "../engine/client.ts";
import { Store } from "../settings/store.ts";
import type { NotDone } from "./models.ts";
import { type Told, toldOf } from "./told.ts";

export interface WroteState {
  /** The folder of the paper that all of this is of. */
  folder: string | null;
  doing: boolean;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** The last the engine said. It stays until it says another. */
  told: Told | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
}

export class Wrote extends Store<WroteState> {
  readonly #engine: Pick<EngineClient, "run">;

  constructor(engine: Pick<EngineClient, "run">) {
    super({ folder: null, doing: false, waitsFor: null, told: null, failed: null });
    this.#engine = engine;
  }

  get busy(): boolean {
    return this.state.doing;
  }

  async look(folder: string): Promise<void> {
    if (this.busy) return;
    // What was written of one paper is of no other.
    const told = this.state.folder === folder ? this.state.told : null;
    this.become({ folder, doing: true, told, failed: null });
    let said = "";
    const job = { command: "review", values: { json: true }, folder };
    const outcome = await this.#engine.run(job, (event) => {
      if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
      else this.become({ waitsFor: waitsAfter(event) });
    }).ended;
    const now = toldOf(outcome);
    this.become({
      doing: false,
      waitsFor: null,
      ...(now ? { told: now } : { failed: { outcome, said } }),
    });
  }
}
