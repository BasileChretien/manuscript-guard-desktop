// The projects opened last, the latest first, kept from one start of the app to the next. The papers
// somebody else wrote are in another such list.

import { samePath } from "../commands/paths.ts";
import { saidOf } from "../shell/audit-files.ts";
import type { Project } from "./project.ts";

/** How many are kept. */
export const MOST = 10;

export interface Kept {
  read: () => Promise<string[]>;
  write: (projects: readonly string[]) => Promise<void>;
}

export interface RecentState {
  projects: readonly string[];
  /** Why the list could not be read or kept the last time, where it could not. */
  fault: string | null;
}

type Change = (projects: readonly string[]) => readonly string[];

export class Recent {
  readonly #kept: Kept;
  readonly #told = new Set<() => void>();
  #state: RecentState = { projects: [], fault: null };
  /** What was changed and is not kept yet. */
  #unkept: readonly Change[] = [];
  #keeping: Promise<void>;

  constructor(kept: Kept) {
    this.#kept = kept;
    this.#keeping = this.#keep();
  }

  get state(): RecentState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  add(folder: string): void {
    this.#change((projects) => {
      const [first] = projects;
      if (first !== undefined && samePath(first, folder)) return projects;
      return [folder, ...without(projects, folder)].slice(0, MOST);
    });
  }

  forget(folder: string): void {
    this.#change((projects) => without(projects, folder));
  }

  /** Adds each project that is opened, once the engine has said that it is one, and not again each
   * time it is looked at: the person may have taken it off. */
  follow(project: Pick<Project, "state" | "subscribe">): () => void {
    let added: string | null = null;
    const look = () => {
      const { next } = project.state;
      const isOne = next?.kind === "project" || next?.kind === "unreadable";
      if (isOne && next.root !== added) this.add(next.root);
      if (isOne || next === null) added = next?.root ?? null;
    };
    look();
    return project.subscribe(look);
  }

  #change(change: Change): void {
    this.#unkept = [...this.#unkept, change];
    this.#become({ projects: change(this.#state.projects) });
    // One after the other, so that the last list is the one that stays.
    this.#keeping = this.#keeping.then(() => this.#keep());
  }

  /** Makes the changes to the list as it is on the disk now, where the app may be running a second
   * time. A list that cannot be read is not written over. What could not be kept is with the next. */
  async #keep(): Promise<void> {
    try {
      const read = await this.#kept.read();
      const changes = this.#unkept;
      const projects = changed(read, changes);
      if (projects !== read) await this.#kept.write(projects);
      this.#unkept = this.#unkept.slice(changes.length);
      this.#become({ projects: changed(projects, this.#unkept), fault: null });
    } catch (error) {
      this.#become({ fault: saidOf(error) });
    }
  }

  #become(state: Partial<RecentState>): void {
    this.#state = { ...this.#state, ...state };
    for (const told of this.#told) told();
  }
}

const changed = (projects: readonly string[], changes: readonly Change[]) =>
  changes.reduce((now, change) => change(now), projects);

const without = (projects: readonly string[], folder: string) =>
  projects.filter((one) => !samePath(one, folder));
