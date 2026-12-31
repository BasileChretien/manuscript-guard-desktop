/** What the shell knows of folders that hold a paper somebody else wrote (src-tauri/src/theirs.rs). */
export interface TheirShell {
  /** The folder the engine marked as such a paper's that this one is, or is in. `null`: none. */
  marked: (folder: string) => Promise<string | null>;
  /** Whether OneDrive copies what is put in this place to the internet. */
  copied: (place: string) => Promise<boolean>;
}
