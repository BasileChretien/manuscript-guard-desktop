/** The computer's own windows for naming a file or a folder. Each gives null where the person
 * closed it without choosing. */
export interface Choose {
  file: () => Promise<string | null>;
  folder: () => Promise<string | null>;
  /** A name for a file that a command will write. */
  newFile: () => Promise<string | null>;
}
