// The paper's text, which the engine alone lists, reads and saves (its docs/serve.md). What it answers
// is checked here, and against the pinned engine in `tests/contract`.

import type { Answer, EngineClient } from "./client.ts";

export type Format = "markdown" | "latex";

/** What a file is, in the order the engine lists them. The covering letter goes with the paper, and is no
 * part of it. */
export const PARTS = ["main", "supplement", "letter"] as const;

/** A file of the text that can be edited. */
export interface TextFile {
  /** Its name as the engine gives it, to be given back so. */
  file: string;
  part: (typeof PARTS)[number];
  format: Format;
  /** `null` where it cannot be read at this moment. */
  digest: string | null;
  /** A script of the analysis that names the file, and may write it. */
  namedBy: string | null;
}

/** A file in the text's folder that is not to be edited. */
export interface LeftOut {
  file: string;
  /** A script writes it, a link leads elsewhere, or something this version of the app has no words for. */
  why: "analysis" | "link" | "other";
  script: string | null;
}

export interface TextFiles {
  files: TextFile[];
  leftOut: LeftOut[];
}

export interface ReadText {
  text: string;
  digest: string;
}

/** Why the engine gave nothing. */
export type Failure =
  | { kind: "refused"; said: string }
  /** It answered something the app cannot read. */
  | { kind: "unread" }
  /** The engine stopped. */
  | { kind: "lost" };

export type Got<Value> = { kind: "given"; value: Value } | Failure;

export type Saved =
  | { kind: "saved"; digest: string }
  /** The file is no longer the one that was read, and nothing was saved. `digest` is that of what is
   * there, and `null` where the file is gone. */
  | { kind: "changed"; digest: string | null }
  /** Windows does not let it be written, as while another program has it. */
  | { kind: "held"; said: string }
  | Failure;

/** The engine's own codes for a text that was not saved, and for a file that is not one of the text. */
const CHANGED = -32003;
const HELD = -32004;
const NO_TEXT = -32602;

export class Texts {
  readonly #engine: Pick<EngineClient, "text">;

  constructor(engine: Pick<EngineClient, "text">) {
    this.#engine = engine;
  }

  async files(folder: string): Promise<Got<TextFiles>> {
    return got(await this.#engine.text("text/files", { folder }), readFiles);
  }

  async read(folder: string, file: string): Promise<Got<ReadText>> {
    return got(await this.#engine.text("text/read", { folder, file }), readText);
  }

  /** What became of a file that the engine lists no more: it is `gone`, or it is `no-part` of the text, as
   * the covering letter of an earlier submission is, whether it is there or not. `null` where it is one of
   * the text again, and why where the engine does not say. */
  async unlisted(
    folder: string,
    file: string,
    digest: string,
  ): Promise<"gone" | "no-part" | Failure | null> {
    // Of the requests about one file, those that compare tell the two apart. This one writes nothing.
    const asked = { folder, file, text: "", digest };
    const answer = await this.#engine.text("text/reworded", asked);
    if (answer.kind !== "refused") return answer.kind === "lost" ? answer : null;
    if (answer.code === NO_TEXT) return "no-part";
    const now = answer.code === CHANGED ? fields(answer.data).digest : undefined;
    if (now === null) return "gone";
    return isText(now) ? null : { kind: "refused", said: answer.said };
  }

  /** Saves the text over the file with this digest, and over no other. */
  async save(folder: string, file: string, { text, digest }: ReadText): Promise<Saved> {
    const answer = await this.#engine.text("text/save", { folder, file, text, digest });
    if (answer.kind === "refused" && answer.code === HELD) {
      return { kind: "held", said: answer.said };
    }
    if (answer.kind === "refused" && answer.code === CHANGED) {
      const now = fields(answer.data).digest;
      return now === null || typeof now === "string"
        ? { kind: "changed", digest: now }
        : { kind: "unread" };
    }
    const saved = got(answer, (value) => {
      const now = fields(value).digest;
      return typeof now === "string" ? now : null;
    });
    return saved.kind === "given" ? { kind: "saved", digest: saved.value } : saved;
  }
}

/** What the engine gave, where the app can read it. */
export function got<Value>(answer: Answer, read: (value: unknown) => Value | null): Got<Value> {
  if (answer.kind === "lost") return answer;
  if (answer.kind === "refused") return { kind: "refused", said: answer.said };
  const value = read(answer.value);
  return value === null ? { kind: "unread" } : { kind: "given", value };
}

type Fields = Partial<Record<string, unknown>>;

const fields = (value: unknown): Fields => (typeof value === "object" && value ? value : {});
const isText = (value: unknown): value is string => typeof value === "string";
const isTextOrNull = (value: unknown): value is string | null => value === null || isText(value);

function readText(value: unknown): ReadText | null {
  const { text, digest } = fields(value);
  return isText(text) && isText(digest) ? { text, digest } : null;
}

function readFiles(value: unknown): TextFiles | null {
  const { files, left_out } = fields(value);
  if (!Array.isArray(files) || !Array.isArray(left_out)) return null;
  const [listed, leftOut] = [files.map(readFile), left_out.map(readLeftOut)];
  // One that is missing from the list would be one a person looks for in vain.
  if (listed.includes(null) || leftOut.includes(null)) return null;
  return { files: listed as TextFile[], leftOut: leftOut as LeftOut[] };
}

function readFile(value: unknown): TextFile | null {
  const { file, format, digest, named_by, ...given } = fields(value);
  const part = PARTS.find((one) => one === given.part);
  if (!isText(file) || !isTextOrNull(digest) || !isTextOrNull(named_by) || !part) return null;
  if (format !== "markdown" && format !== "latex") return null;
  return { file, part, format, digest, namedBy: named_by };
}

function readLeftOut(value: unknown): LeftOut | null {
  const { file, why, script } = fields(value);
  if (!isText(file) || !isTextOrNull(script)) return null;
  return { file, why: why === "analysis" || why === "link" ? why : "other", script };
}
