/** What the shell knows of folders that hold a paper somebody else wrote (src-tauri/src/theirs.rs). */
export interface TheirShell {
  /** The folder the engine marked as such a paper's that this one is, or is in. `null`: none. */
  marked: (folder: string) => Promise<string | null>;
  /** Whether OneDrive copies what is put in this place to the internet. */
  copied: (place: string) => Promise<boolean>;
  /** The files of an audit in this folder that are the app's own, by their paths from it. They go when
   * another audit begins and when the app closes, and one that the person wrote in is none of them. */
  ours: (folder: string) => Promise<string[]>;
}
