// The versions of a text that the person did not take, which the shell keeps for 30 days
// (src-tauri/src/aside.rs).

import type { Copies, Typed } from "./unsaved.ts";

/** What the person had typed, or what was in the file. */
export type Whose = "mine" | "file";

/** A text the shell keeps. */
export interface Copy extends Typed {
  /** Since when, in milliseconds since 1970. */
  kept: number;
}

export interface Version extends Copy {
  whose: Whose;
}

export interface Aside {
  /** The latest first, of every paper. `unread` counts those that cannot be read. */
  held: () => Promise<{ versions: Version[]; unread: number }>;
  keep: (typed: Typed, whose: Whose) => Promise<void>;
  drop: (version: Copy) => Promise<void>;
}

/** The safety copies, with those of before this start of the app. */
export interface HeldCopies extends Copies {
  /** `unread` counts those that are damaged, and `busy` those that another program has at this moment,
   * which are given once it has done. */
  held: () => Promise<{ copies: Copy[]; unread: number; busy: number }>;
}
