// The projects opened last, the latest first, kept from one start of the app to the next.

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
  /** What was changed before the list was read, to be done on what is read; `null` once it is. */
  #early: Change[] | null = [];
  /** Whether there is a list on the disk that could not be read, and must not be written over. */
  #unread = false;
  /** One write at a time, so that the last list is the one that stays. */
  #writing: Promise<void> = Promise.resolve();

  constructor(kept: Kept) {
    this.#kept = kept;
    void this.#read();
  }

  get state(): RecentState {
    return this.#state;
  }

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  add(folder: string): void {
    const [first] = this.#state.projects;
    if (first !== undefined && samePath(first, folder)) return;
    this.#change((projects) => [folder, ...without(projects, folder)].slice(0, MOST));
  }

  forget(folder: string): void {
    this.#change((projects) => without(projects, folder));
  }

  /** Adds each project that is opened, once the engine has said that it is one. */
  follow(project: Pick<Project, "state" | "subscribe">): () => void {
    const look = () => {
      const { next } = project.state;
      if (next?.kind === "project" || next?.kind === "unreadable") this.add(next.root);
    };
    look();
    return project.subscribe(look);
  }

  #change(change: Change): void {
    this.#become({ projects: change(this.#state.projects) });
    if (this.#early) this.#early.push(change);
    else if (!this.#unread) this.#write();
  }

  async #read(): Promise<void> {
    try {
      const read: readonly string[] = await this.#kept.read();
      const early = this.#early ?? [];
      this.#early = null;
      this.#become({ projects: early.reduce((projects, change) => change(projects), read) });
      if (early.length > 0) this.#write();
    } catch (error) {
      this.#early = null;
      this.#unread = true;
      this.#become({ fault: saidOf(error) });
    }
  }

  #write(): void {
    const { projects } = this.#state;
    this.#writing = this.#writing.then(async () => {
      try {
        await this.#kept.write(projects);
        this.#become({ fault: null });
      } catch (error) {
        this.#become({ fault: saidOf(error) });
      }
    });
  }

  #become(state: Partial<RecentState>): void {
    this.#state = { ...this.#state, ...state };
    for (const told of this.#told) told();
  }
}

const without = (projects: readonly string[], folder: string) =>
  projects.filter((one) => !samePath(one, folder));
