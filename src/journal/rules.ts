// The rules of a journal that a person is asked about, as the page has them: in which part each is, what is
// filled in to give one, and how that is given to the engine. Whether it is a value of the rule is the
// engine's to say, and it refuses what is not. `tests/contract` holds this list to the engine's.

/** What a field takes. Of a list, one of these words, which are the engine's. */
export type Takes = "line" | "lines" | readonly string[];

const YES_NO = ["yes", "no"] as const;

/** How a rule is filled in. */
type Kind =
  /** One value, or the lines of one. */
  | { kind: "value"; takes: Takes }
  /** A statement is given by the heading it stands under. What the engine keeps is a pattern that finds it. */
  | { kind: "statement" }
  | { kind: "style" }
  /** Several values with one sentence of the page. One that is left alone stays. */
  | { kind: "parts"; takes: Readonly<Record<string, Takes>> };

const value = (takes: Takes) => ({ kind: "value", takes }) as const;
const LINE = value("line");
const LINES = value("lines");
const STATEMENT = { kind: "statement" } as const;
const BOX = {
  kind: "parts",
  takes: {
    heading: "line",
    required: YES_NO,
    items_min: "line",
    items_max: "line",
    item_max_chars: "line",
    item_max_words: "line",
    max_words: "line",
    headings: "lines",
    file: ["separate", "manuscript"],
  },
} as const;

/** In the engine's order. */
export const RULES = {
  "limits.abstract_words": LINE,
  "limits.main_text_words": LINE,
  "limits.total_words": LINE,
  "limits.title_characters": LINE,
  "limits.references": LINE,
  "limits.figures": LINE,
  "limits.tables": LINE,
  "limits.display_items": LINE,
  "limits.keywords": LINE,
  "limits.authors": LINE,
  "structure.required_sections": LINES,
  "structure.abstract_structured": value(YES_NO),
  "structure.abstract_headings": LINES,
  "structure.abstract_title": LINE,
  "required_statements.funding": STATEMENT,
  "required_statements.competing-interests": STATEMENT,
  "required_statements.ethics": STATEMENT,
  "required_statements.consent": STATEMENT,
  "required_statements.data-availability": STATEMENT,
  "required_statements.author-contributions": STATEMENT,
  "required_statements.trial-registration": STATEMENT,
  "required_statements.use-of-ai": STATEMENT,
  references: { kind: "style" },
  "submission.main_document": LINES,
  english_variant: value(["en-GB", "en-US", "either"]),
  blinding: value(["single", "double", "triple", "open"]),
  reporting_guidelines: LINES,
  "boxes.highlights": BOX,
  "boxes.key-points": BOX,
  "boxes.research-in-context": BOX,
  "boxes.plain-language-summary": BOX,
  "graphical_abstract.required": value(YES_NO),
  "graphical_abstract.width_px": LINE,
  "graphical_abstract.height_px": LINE,
  "graphical_abstract.min_width_px": LINE,
  "graphical_abstract.min_height_px": LINE,
  "graphical_abstract.aspect_ratio": LINE,
  "graphical_abstract.min_dpi": LINE,
  "graphical_abstract.formats": LINES,
  "graphical_abstract.max_file_mb": LINE,
  "graphical_abstract.max_words": LINE,
  "graphical_abstract.max_labels": LINE,
  "graphical_abstract.alt_text_max_chars": LINE,
  "graphical_abstract.min_text_pt": LINE,
  "figures.formats": LINES,
  "figures.min_dpi": {
    kind: "parts",
    takes: { halftone: "line", combination: "line", line_art: "line" },
  },
  "figures.max_dpi": LINE,
  "figures.widths_mm": LINES,
  "figures.max_height_mm": LINE,
  "figures.max_file_mb": LINE,
  "figures.min_text_pt": LINE,
  "figures.min_line_pt": LINE,
  "figures.legend_words": LINE,
  "figures.alt_text": value(["required", "requested"]),
  "figures.alt_text_max_chars": LINE,
  "figures.print": value(["colour", "greyscale"]),
  "figures.applies_from": value(["submission", "acceptance"]),
} as const satisfies Readonly<Record<string, Kind>>;
export type RuleName = keyof typeof RULES;

export const isRule = (name: string): name is RuleName => Object.hasOwn(RULES, name);

/** The parts that a person can say of as a whole that the journal asks nothing there. */
export const BLOCKS = ["boxes", "graphical_abstract", "figures"] as const;
export type Block = (typeof BLOCKS)[number];
/** What is asked of the paper's own text comes before them. */
export const PARTS = ["text", ...BLOCKS] as const;
export type Part = (typeof PARTS)[number];

export const partOf = (rule: string): Part =>
  BLOCKS.find((one) => rule.startsWith(`${one}.`)) ?? "text";

/** What a field of a rule is known by. */
export type FieldName =
  | ("value" | "statement" | "style_name" | "numbered")
  | keyof (typeof BOX)["takes"]
  | keyof (typeof RULES)["figures.min_dpi"]["takes"];

export interface Field {
  name: FieldName;
  takes: Takes;
  /** What is there now, as it is typed. */
  now: string;
}

/** What is filled in, by the name of the field. What the person left alone is not here. */
export type Typed = Readonly<Partial<Record<FieldName, string>>>;

const NUMBERED = ["numbered", "not-numbered"] as const;
/** What the app has words for, of the values that a field takes or a rule has. */
export type Worded = (typeof YES_NO)[number] | (typeof NUMBERED)[number];
export const isWorded = (value: string): value is Worded =>
  [...YES_NO, ...NUMBERED].some((one) => one === value);
/** What a person would type for this value of it, field by field. */
export const typedOf = (rule: RuleName, value: unknown): Typed =>
  Object.fromEntries(fieldsOf(rule, value).map(({ name, now }) => [name, now]));
/** What a yes or a no is of this part of a rule, as it is typed. */
export const typedFlag = (name: string, isSo: boolean): Worded =>
  (name === "numbered" ? NUMBERED : YES_NO)[isSo ? 0 : 1];

/** The fields of a rule, with what the profile has of it. */
export function fieldsOf(rule: RuleName, now: unknown): Field[] {
  const kind: Kind = RULES[rule];
  const parts = (typeof now === "object" && now !== null ? now : {}) as Record<string, unknown>;
  switch (kind.kind) {
    case "value":
      return [{ name: "value", takes: kind.takes, now: typedAs(now) }];
    case "statement":
      return [{ name: "statement", takes: "line", now: "" }];
    case "style": {
      const { style_name: name, numbered } = parts;
      const isSaid = typeof numbered === "boolean";
      return [
        { name: "style_name", takes: "line", now: typedAs(name) },
        { name: "numbered", takes: NUMBERED, now: isSaid ? typedFlag("numbered", numbered) : "" },
      ];
    }
    case "parts":
      return Object.entries(kind.takes).map(([name, takes]) => ({
        ...{ name: name as FieldName, takes },
        now: name === "heading" ? headingOf(typedAs(parts[name])) : typedAs(parts[name]),
      }));
  }
}

function typedAs(now: unknown): string {
  if (now === null || now === undefined) return "";
  if (typeof now === "boolean") return now ? "yes" : "no";
  return Array.isArray(now) ? now.join("\n") : String(now);
}

/** The heading of a box as the page writes it, where the pattern that finds it is no more than that. */
export const headingOf = (pattern: string): string =>
  /^\^([\p{L}\p{N} ]|\\?-)+\$$/u.test(pattern)
    ? pattern.slice(1, -1).replaceAll("\\-", "-")
    : pattern;

const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((one) => one.trim())
    .filter((one) => one !== "");

/** The fields that hold something else than what is there. */
export const changedIn = (fields: readonly Field[], typed: Typed): Field[] =>
  fields.filter(({ name, now }) => {
    const text = typed[name];
    return text !== undefined && linesOf(text).join("\n") !== linesOf(now).join("\n");
  });

/** What is given to the engine for what is filled in. Nothing, where that is what is there: the engine then
 * takes the rule as the profile has it. What is emptied is given as empty, and it refuses that. */
export function valuesOf(rule: RuleName, now: unknown, typed: Typed): string[] {
  const fields = fieldsOf(rule, now);
  const changed = changedIn(fields, typed);
  if (changed.length === 0) return [];
  const textOf = ({ name, now: before }: Field) => linesOf(typed[name] ?? before);
  const { kind } = RULES[rule];
  // The engine keeps what it is not told of a style, and the person sees both.
  const given = (kind === "style" ? fields : changed).map(
    (one) => [one.name, textOf(one)] as const,
  );
  if (kind !== "parts") {
    const values = given.flatMap(([, lines]) => lines);
    return values.length > 0 ? values : [""];
  }
  return given.flatMap(([name, lines]) =>
    (lines.length > 0 ? lines : [""]).map((line) => `${name}=${line}`),
  );
}

/** The field that was emptied and that the engine would keep without a word. */
export const emptiedIn = (rule: RuleName, now: unknown, typed: Typed): FieldName | null =>
  RULES[rule].kind === "style"
    ? (changedIn(fieldsOf(rule, now), typed).find(({ name }) => typed[name]?.trim() === "")?.name ??
      null)
    : null;
