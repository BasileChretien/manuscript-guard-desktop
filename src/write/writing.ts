// The papers whose text was opened since the app began, and what was typed before that and never saved.
// There is one for the whole app, beside the session.

import { samePath } from "../commands/paths.ts";
import type { EngineClient } from "../engine/client.ts";
import { Texts } from "../engine/texts.ts";
import type { Project } from "../project/project.ts";
import { saidOf } from "../shell/audit-files.ts";
import type { Aside, Copy, HeldCopies } from "./aside.ts";
import type { Edit } from "./open-text.ts";
import { Paper, type PaperParts } from "./paper.ts";
import { safetyCopies } from "./unsaved.ts";

export class Writing {
  readonly #parts: PaperParts;
  readonly #told = new Set<() => void>();
  #papers: readonly Paper[] = [];
  #before: readonly Copy[] = [];
  #state = { unread: 0, fault: null as string | null };
  #changes = 0;
  /** The project whose page for writing the person is at. The window can lose its pages with the
   * engine, and comes back to this one. */
  on: string | null = null;

  constructor(engine: Pick<EngineClient, "text">, copies: HeldCopies, aside: Aside, edit: Edit) {
    const before = {
      known: this.#find(copies),
      of: (project: string) => this.#before.filter((one) => samePath(one.project, project)),
      forget: (copy: Copy) => {
        this.#before = this.#before.filter((one) => one !== copy);
        this.#tell();
      },
    };
    this.#parts = { texts: new Texts(engine), safety: safetyCopies(copies), aside, edit, before };
  }

  /** Counts what has changed, for who draws from it. */
  readonly changes = (): number => this.#changes;

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  /** How many safety copies of before cannot be read, or why none could be. */
  get before(): { unread: number; fault: string | null } {
    return this.#state;
  }

  /** The text of the project in this folder, the same as long as the app runs. */
  of(root: string): Paper {
    const known = this.#papers.find((one) => samePath(one.root, root));
    if (known) return known;
    const paper = new Paper(root, this.#parts);
    paper.subscribe(this.#tell);
    this.#papers = [...this.#papers, paper];
    return paper;
  }

  /** Looks at the text of the project that is open each time something in its folder has changed. */
  follow(project: Pick<Project, "state" | "subscribe">): () => void {
    let heard = project.state.changes;
    return project.subscribe(() => {
      const { changes, changing, next } = project.state;
      if (changing || changes === heard) return;
      heard = changes;
      const root = next?.root;
      if (!root) return;
      const paper = this.#papers.find((one) => samePath(one.root, root));
      if (paper?.state.files) void paper.look();
    });
  }

  async #find(copies: HeldCopies): Promise<void> {
    try {
      const { copies: before, unread } = await copies.held();
      this.#before = before;
      this.#state = { unread, fault: null };
    } catch (error) {
      this.#state = { unread: 0, fault: saidOf(error) };
    }
    this.#tell();
  }

  readonly #tell = (): void => {
    this.#changes += 1;
    for (const told of this.#told) told();
  };
}
