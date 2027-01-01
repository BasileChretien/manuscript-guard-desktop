// Which pack is in the project's folder, as the engine says it (`submit --made --json`, by its own schema
// `submit-made`), whoever made it and when. The app's own last run cannot say: its folder can have been
// deleted since, and the pack made again in another program.

import type { Outcome } from "../engine/client.ts";
import { documentOf } from "../engine/providers.ts";
import type { NotDone } from "../panel/models.ts";
import { EachPaper, type Engine, OfPaper, type Read, type Whose } from "../project/of-paper.ts";

/** What the files of a pack are, in the order the page has them: what is read first, then what goes
 * with it, and the list of them all. */
export const KINDS = [
  "manuscript",
  "marked-up",
  "supplement",
  "box",
  "title-page",
  "credit-statement",
  "declarations",
  "abstract",
  "covering-letter",
  "response-letter",
  "journal-checklist",
  "reporting",
  "figure",
  "alternative-text",
  "coauthor-verification",
  "latex-source",
  "manifest",
] as const;

/** What has the engine's `submit` say it, and make none. */
export const LOOK = { made: true, json: true } as const;

/** A file the pack was made with. */
export interface Put {
  name: string;
  path: string;
  /** Null where the pack is older than the engine's word for it. */
  kind: string | null;
  /** What became of it. `unreadable`: nobody can tell, as where another program has it open. */
  since: "as-made" | "changed" | "missing" | "unreadable";
}

export interface Pack {
  /** Whether its checks passed as it was made, or null where it does not say. */
  checked: boolean | null;
  /** False where a revision was opened since: it is then the one the journal has. */
  this_submission: boolean;
  version: "current" | "earlier" | "unknown";
  /** Each part of the paper that has changed since. */
  changed: string[];
  /** Each part that nothing can be said of, as what a document was built from that was given to the
   * engine in another program. */
  not_compared: string[];
  files: Put[];
  /** How one of its kind is made again. Its `values` are null where there is something to do first. */
  again: { says: string; values: Record<string, unknown> | null };
}

export interface There {
  folder: string;
  /** `part`: files and no list of them. `unread`: a list that is not the engine's. */
  state: "none" | "part" | "unread" | "made";
  /** There where it is `made`, and only there. */
  pack: Pack | null;
  /** The files in its folder that no list names. */
  unlisted: string[];
  /** What the engine's checks find of it. */
  findings: { code: string; severity: string; message: string }[];
}

/** What they find where it is of an earlier version, which `version` and `changed` say too. */
const STALE = "pack-stale";

/** What they find of it beside that. */
export const foundOf = ({ findings }: There): There["findings"] =>
  findings.filter(({ code }) => code !== STALE);

export const thereOf = (outcome: Outcome): There | null =>
  documentOf<There>(outcome, "manuscript-guard/submit-made/1");

export interface ThereState {
  /** The last the engine said. It stays until it says another, or until a pack was asked for. */
  told: There | null;
  /** Why it could not be read the last time, where it could not. */
  failed: NotDone | null;
  /** Whether the paper's files have changed since it was asked. */
  isOld: boolean;
  /** Whether the engine said not to send the last one this page had made, which its folder does not say. */
  isHeld: boolean;
  doing: "reading" | null;
  waitsFor: string | null;
}

export class PackOf extends OfPaper<ThereState> {
  /** Counts the changes of the files. */
  #changes = 0;

  constructor(engine: Engine, root: string) {
    const nothing = { told: null, failed: null, isOld: false, isHeld: false };
    super(engine, root, { ...nothing, doing: null, waitsFor: null });
  }

  protected override changed(): void {
    this.#changes += 1;
    this.become({ isOld: true });
    this.again();
  }

  /** One was asked for, so that what was said of the folder is no longer known to be so. `isHeld` is
   * whether the one that was made is not to be sent, or null where none was. */
  readonly renew = (isHeld: boolean | null): void => {
    this.become({ told: null, failed: null, ...(isHeld !== null && { isHeld }) });
    this.again();
  };

  protected async read(whose: Whose): Promise<Read<ThereState>> {
    const before = this.#changes;
    const done = await this.runs(whose, "submit", LOOK);
    if (done.outcome.kind === "stopped") return { now: {}, gaveWay: true };
    const told = thereOf(done.outcome);
    const isOld = before !== this.#changes;
    const isGone = told?.state === "none";
    return {
      now: { told, failed: told ? null : done, isOld, ...(isGone && { isHeld: false }) },
      gaveWay: false,
    };
  }
}

export class Packs extends EachPaper<PackOf> {
  constructor(engine: Engine) {
    super((root) => new PackOf(engine, root));
  }
}
