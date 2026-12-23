// What `check`, `audit` and `compare` found, as their `--json` gives it. The engine announces no
// schema for it yet, so what is read here is checked here, and against the pinned engine in
// `tests/contract`.

/** What must be fixed now, what to look at, and what is only said. The first is the gravest. */
export const SEVERITIES = ["fail", "warn", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** What is said of one place. */
export interface Part {
  message: string;
  path: string | null;
  line: number | null;
  /** The words of the paper it is about. */
  context: string | null;
}

export interface Finding extends Part {
  gate: string;
  code: string;
  severity: Severity;
  /** What to do about it. */
  hint: string | null;
  /** The same from one run to the next, wherever the finding has moved. */
  key: string;
  /** The part of an audit or a comparison it belongs to. */
  section: string | null;
  /** Whether it asks the author something, and says of nothing that it is wrong. */
  question: boolean;
  /** Each place, for one finding on several, such as the short forms never defined. */
  parts: Part[];
}

export interface Report {
  /** The engine's own verdict. An audit does not count every failure in it, so it is never the only
   * thing to go by: `mustFix`. */
  ok: boolean;
  findings: Finding[];
  /** What the engine says it checked and did not, a line each, or what its matches are worth. */
  statement: string[];
}

/** The report, or `null` where any of it cannot be read: a finding left out would be one the person
 * is never told of. */
export function readReport(json: unknown): Report | null {
  if (!isObject(json) || typeof json.ok !== "boolean" || !Array.isArray(json.findings)) return null;
  const findings = json.findings.map(readFinding);
  const statement = readStatement(json);
  if (!statement || !findings.every((one) => one !== null)) return null;
  return { ok: json.ok, findings, statement };
}

/** `check` says what was checked in lines, and `audit` says what a match is worth. */
function readStatement(json: Record<string, unknown>): string[] | null {
  const { assurance } = json;
  if (assurance !== undefined) {
    return Array.isArray(assurance) && assurance.every((one) => typeof one === "string")
      ? assurance
      : null;
  }
  const worth = [json.what_a_match_is_worth, json.what_an_abstract_match_is_worth];
  const verdicts = worth.map((one) => (isObject(one) ? one.verdict : null)).filter(isText);
  return [...new Set(verdicts)];
}

function readFinding(one: unknown): Finding | null {
  if (!isObject(one)) return null;
  const { gate, code, key } = one;
  const severity = SEVERITIES.find((known) => known === one.severity);
  const part = readPart(one);
  // Each kind of finding has a name of its own for its places: `forms`, `entries`.
  const lists = Object.values(one).filter((each) => Array.isArray(each) && each.some(isObject));
  const parts = lists.flat().map(readPart);
  if (!isText(gate) || !isText(code) || !isText(key) || !severity || !part) return null;
  if (!parts.every((each) => each !== null)) return null;
  return {
    ...{ gate, code, severity, key, ...part, parts },
    hint: text(one.hint),
    section: text(one.section),
    question: one.question === true,
  };
}

function readPart(one: unknown): Part | null {
  if (!isObject(one) || !isText(one.message)) return null;
  const { message, line } = one;
  return {
    message,
    path: text(one.path),
    line: typeof line === "number" ? line : null,
    context: text(one.context),
  };
}

const isObject = (one: unknown): one is Record<string, unknown> =>
  typeof one === "object" && one !== null && !Array.isArray(one);
const isText = (one: unknown): one is string => typeof one === "string" && one !== "";
const text = (one: unknown) => (isText(one) ? one : null);

/** Whether anything must be fixed now, by the engine's verdict or by any one finding. */
export const mustFix = ({ ok, findings }: Report): boolean =>
  !ok || findings.some((one) => one.severity === "fail");

export interface Filter {
  gate: string | null;
  severity: Severity | null;
}

/** Those the person asks for, the gravest first, and in the engine's order within. */
export function filtered(findings: readonly Finding[], { gate, severity }: Filter): Finding[] {
  return SEVERITIES.filter((one) => severity === null || one === severity).flatMap((one) =>
    findings.filter((found) => found.severity === one && (gate === null || found.gate === gate)),
  );
}

export interface Change {
  /** Those that were not there before. */
  fresh: ReadonlySet<Finding>;
  gone: Finding[];
}

/** What has changed from one run to the next. Two findings can share a key, so they are counted. The
 * engine makes the key of the sentence the finding stands in: change it, and all it holds is new. */
export function compared(before: readonly Finding[], now: readonly Finding[]): Change {
  return { fresh: new Set(beyond(now, before)), gone: beyond(before, now) };
}

/** Those of `these` that `those` do not match, one for one. */
function beyond(these: readonly Finding[], those: readonly Finding[]): Finding[] {
  const left = new Map<string, number>();
  for (const { key } of those) left.set(key, (left.get(key) ?? 0) + 1);
  return these.filter(({ key }) => {
    const count = left.get(key) ?? 0;
    left.set(key, count - 1);
    return count <= 0;
  });
}

/** A path as a person knows it: from the folder it ran in, where it is there. */
export function placed(path: string, folder: string): string {
  const root = `${folder.replace(/[\\/]+$/, "")}/`;
  const plain = (one: string) => one.replaceAll("\\", "/").toLowerCase();
  return plain(path).startsWith(plain(root)) ? path.slice(root.length) : path;
}
