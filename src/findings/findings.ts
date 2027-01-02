// What `check`, `audit`, `compare` and `build` found, as their `--json` gives it. What is read here is
// checked here, and against the pinned engine in `tests/contract`.

import type { Route } from "../engine/capabilities.ts";
import type { Lines, OnLine } from "./lines.ts";

/** What must be fixed now, what to look at, and what is only said. The first is the gravest. */
export const SEVERITIES = ["fail", "warn", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

/** Where in a file: at a line of a text, at a line of a PDF's page, which the PDF may number
 * otherwise, or at a paragraph of a Word file under its heading, where 0 is the heading itself. */
export type Place =
  | ({ kind: "line" } & OnLine)
  | { kind: "page"; page: number; line: number; printed: number | null }
  | { kind: "paragraph"; heading: string | null; paragraph: number };

/** What is said of one place. */
export interface Part {
  message: string;
  path: string | null;
  place: Place | null;
  /** The words of the paper it is about. */
  context: string | null;
  /** The same from one run to the next, wherever it has moved. Not every place of a finding has one. */
  key: string | null;
}

export interface Finding extends Part {
  gate: string;
  code: string;
  severity: Severity;
  /** What to do about it. */
  hint: string | null;
  key: string;
  /** The part of an audit or a comparison it belongs to. */
  section: string | null;
  /** Whether it asks the author something, and says of nothing that it is wrong. */
  question: boolean;
  /** Whether a comparison says it is new in the second version or stood in the first. */
  mark: string | null;
  /** Each place, for one finding on several, such as the short forms never defined. */
  parts: Part[];
  /** What answers it, `null` where nothing does, as in a paper that may have been sent in confidence,
   * and `undefined` where the engine does not say. */
  route?: Route | null | undefined;
}

/** What a statement of the engine's is about: what was checked, or what a match is worth. */
export const ABOUT = {
  what_a_match_is_worth: "match",
  what_a_rounding_is_worth: "rounding",
  what_a_percentage_is_worth: "percentage",
  what_an_abstract_match_is_worth: "abstract",
} as const;
export type About = "checked" | "package" | (typeof ABOUT)[keyof typeof ABOUT];

export interface Statement {
  about: About;
  says: string;
}

export interface Report {
  /** The engine's own verdict. An audit does not count every failure in it, so it is never the only
   * thing to go by: `mustFix`. */
  ok: boolean;
  findings: Finding[];
  /** The stage of the paper a check was made for: what is not due yet at that stage is not to fix. */
  stage: string | null;
  /** How many of each thing was read, compared or set aside, under the engine's names. */
  counts: [name: string, count: number][];
  /** Whether the engine says that it compared no number with the analysis. */
  uncompared: boolean;
  statements: Statement[];
}

/** The report, or `null` where any of it cannot be read: a finding left out would be one the person
 * is never told of. */
export function readReport(json: unknown): Report | null {
  if (!isObject(json) || typeof json.ok !== "boolean" || !Array.isArray(json.findings)) return null;
  const findings = json.findings.map(readFinding);
  const statements = readStatements(json);
  const counts = readCounts(json.counts);
  if (!statements || !counts || !findings.every((one) => one !== null)) return null;
  // A build that stopped before the checks: nothing was looked for.
  if (json.stage === null) return null;
  const { ok, stage, compared } = json;
  return { ok, findings, stage: text(stage), counts, uncompared: compared === false, statements };
}

function readCounts(counts: unknown = {}): Report["counts"] | null {
  if (!isObject(counts)) return null;
  const read = Object.entries(counts);
  return read.every((one): one is [string, number] => isNumber(one[1])) ? read : null;
}

/** `check` says what was checked in lines, and `audit` says what each kind of match is worth. */
function readStatements(json: Record<string, unknown>): Statement[] | null {
  const { assurance = [], package_said } = json;
  if (!Array.isArray(assurance) || !assurance.every((one) => typeof one === "string")) return null;
  const said: Statement[] = [];
  if (assurance.length > 0) said.push({ about: "checked", says: assurance.join("\n") });
  for (const [name, about] of Object.entries(ABOUT)) {
    const worth = json[name] ?? null;
    if (worth === null) continue;
    if (!isObject(worth) || !isText(worth.verdict)) return null;
    said.push({ about, says: worth.verdict });
  }
  if (isText(package_said)) said.push({ about: "package", says: package_said });
  return said;
}

/** One finding, or `null` where it cannot be read. */
export function readFinding(one: unknown): Finding | null {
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
    ...{ gate, code, severity, ...part, key, parts },
    hint: text(one.hint),
    section: text(one.section),
    question: one.question === true,
    mark: text(one.mark),
    route: one.route === undefined ? undefined : readRoute(one.route),
  };
}

/** `null` too where it cannot be read: what answers the code elsewhere may be wrong for this paper. */
function readRoute(one: unknown): Route | null {
  if (!isObject(one) || !isText(one.who)) return null;
  const { skill, command, who } = one;
  if (skill !== null && !isText(skill)) return null;
  if (command !== null && !(Array.isArray(command) && command.every(isText))) return null;
  return { skill, command, who };
}

function readPart(one: unknown): Part | null {
  if (!isObject(one) || !isText(one.message)) return null;
  return {
    message: one.message,
    path: text(one.path),
    place: readPlace(one),
    context: text(one.context),
    key: text(one.key),
  };
}

function readPlace(one: Record<string, unknown>): Place | null {
  const { line, page, printed_line, heading, paragraph, col, last_col } = one;
  if (isNumber(paragraph)) return { kind: "paragraph", heading: text(heading), paragraph };
  if (!isNumber(line)) return null;
  if (!isNumber(page)) {
    const [first, last] = [col, last_col].map((each) => (isNumber(each) ? each : null));
    return { kind: "line", line, first: first ?? null, last: last ?? null };
  }
  return {
    kind: "page",
    page,
    line,
    printed: isNumber(printed_line) ? printed_line : null,
  };
}

/** The language server's grades, by their numbers. Any other is only said. */
const GRADES: Partial<Record<number, Severity>> = { 1: "fail", 2: "warn" };

/** One finding of the language server, as `check` would give it of the same text, which is that of the
 * file at `path`. It gives what is wrong and what to do as one message, on two lines. */
export function readDiagnostic(one: unknown, path: string, lines: Lines): Finding | null {
  if (!isObject(one) || !isText(one.message) || !isObject(one.data)) return null;
  const { code, severity } = one;
  const { gate, key, route } = one.data;
  const [start, end] = isObject(one.range) ? [one.range.start, one.range.end] : [];
  if (!isObject(start) || !isObject(end)) return null;
  if (!isNumber(start.line) || !isNumber(start.character) || !isNumber(end.character)) return null;
  if (!isText(gate) || !isText(code) || !isText(key)) return null;
  const [message = "", ...hint] = one.message.split("\n");
  return {
    ...{ gate, code, key, message, path },
    severity: (isNumber(severity) && GRADES[severity]) || "info",
    place: { kind: "line", ...lines.onLine(start.line, start.character, end.character) },
    hint: text(hint.join("\n")),
    ...{ context: null, section: null, question: false, mark: null, parts: [] },
    route: route === undefined ? undefined : readRoute(route),
  };
}

export const isObject = (one: unknown): one is Record<string, unknown> =>
  typeof one === "object" && one !== null && !Array.isArray(one);
export const isNumber = (one: unknown): one is number => typeof one === "number";
export const isText = (one: unknown): one is string => typeof one === "string" && one !== "";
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
  /** Those that were not there before: findings, and places of a finding that was. */
  fresh: ReadonlySet<Part>;
  gone: Part[];
}

/** What has changed from one run to the next. The engine makes the key of the sentence the finding
 * stands in: change it, and all it holds is new. */
export function compared(before: readonly Finding[], now: readonly Finding[]): Change {
  const fresh = beyond(now, before);
  const gone = beyond(before, now);
  // Of a finding on several places the key can stay while they change, and each has its own.
  const places = (all: readonly Finding[], but: readonly Finding[]) =>
    all.filter((one) => !but.includes(one)).flatMap((one) => one.parts);
  return {
    fresh: new Set<Part>([...fresh, ...beyond(places(now, fresh), places(before, []))]),
    gone: [...gone, ...beyond(places(before, gone), places(now, []))],
  };
}

/** Those of `these` that `those` do not match, one for one, each in its own file: two papers can give
 * one key. What a paper that was given another name holds is new, and gone where it was. */
function beyond<One extends Part>(these: readonly One[], those: readonly One[]): One[] {
  const by = (one: Part) => one.key && `${alike(one.key)} ${one.path}`;
  const left = Map.groupBy(those, by);
  return these.filter((one) => by(one) !== null && left.get(by(one))?.pop() === undefined);
}

/** The key without the number the engine gives to two alike in one sentence, `45#2`, and to neither
 * once one of them is put right. */
const alike = (key: string) => key.replace(/(?<=\S)#\d+(?=\|[^|]*$)/, "");

/** A path as a person knows it: from the folder it ran in, where it is there. */
export function placed(path: string, folder: string): string {
  const root = `${folder.replace(/[\\/]+$/, "")}/`;
  const plain = (one: string) => one.replaceAll("\\", "/").toLowerCase();
  return plain(path).startsWith(plain(root)) ? path.slice(root.length) : path;
}
