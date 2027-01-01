// What the engine says of the co-authors of a paper, in the shape of its schemas `checker-status`,
// `checker-build`, `checker-import` and `approve`.

import type { InText } from "../../src/co-authors/FromWord.tsx";
import type {
  Approval,
  Given,
  Look,
  Pages,
  Person,
  Recorded,
  Returned,
  Standing,
} from "../../src/co-authors/told.ts";
import type { Change, Noted, WordLook } from "../../src/co-authors/word-file.ts";
import type { Command } from "../../src/engine/capabilities.ts";
import type { Outcome } from "../../src/engine/client.ts";
import type { Comment, Commented } from "../../src/panel/comments.ts";
import { done } from "./ai-use.ts";
import { command } from "./shell.ts";

export const ADA = "Ada Example";
export const BLAISE = "Blaise Sample";
export const CLEO = "Cléo 論";

/** The engine's `checker`, by the arguments that the page is there for. */
export const CHECKS: Command = {
  ...command("checker", "send a co-author the numbers to check, and take their answers back"),
  arguments: {
    type: "object",
    properties: {
      verb: { type: "string", enum: ["build", "import"], "x-argv": { position: 0 } },
      dry_run: { type: "boolean", "x-argv": { option: "--dry-run", sets: true } },
    },
    additionalProperties: false,
    required: ["verb"],
  },
};
/** The same as an engine has it that cannot look at a file before it records it. */
export const CHECKS_BLINDLY: Command = {
  ...CHECKS,
  arguments: {
    ...CHECKS.arguments,
    properties: { verb: { type: "string", "x-argv": { position: 0 } } },
  },
};

export const person = (by: string, more: Partial<Person> = {}): Person => ({
  ...{ by, author: true, why: null, page: null, not_from_a_page: 0 },
  answers: { ok: 0, wrong: 0, code: 0, unsure: 0 },
  comments: { filed: 0, open: 0 },
  ...more,
});

export const recorded = (more: Partial<Recorded> = {}): Recorded => ({
  ...{ by: ADA, from_page: true, id: "1cab95912ebd", title: "2.6 — lit.background.ror" },
  ...{ status: "wrong", note: "the source says 2.8" },
  ...more,
});

/** Three authors, for whom no page is made yet. */
export const NOBODY_YET: Standing = {
  refused: null,
  counts: { items: 12, outstanding: 12, already: 0 },
  people: [person(ADA), person(BLAISE), person(CLEO)],
  ...{ flags: [], disagreements: [], changed: [], earlier: [], gone: [] },
  ...{ unread_comments: [], notes: [] },
};

/** The same once the first has answered from her page, and the second from none. */
export const SOME_ANSWERED: Standing = {
  ...NOBODY_YET,
  counts: { items: 12, outstanding: 4, already: 2 },
  people: [
    person(ADA, {
      page: {
        built_on: "2026-12-29T18:21:48+09:00",
        file: "checks/check-ada-example.html",
        there: true,
        asks_now: true,
      },
      answers: { ok: 7, wrong: 1, code: 0, unsure: 0 },
      comments: { filed: 3, open: 2 },
    }),
    person(BLAISE, {
      page: {
        built_on: "2026-12-20T08:00:00+09:00",
        file: "D:/sent/check-blaise-sample.html",
        there: false,
        asks_now: false,
      },
      answers: { ok: 1, wrong: 0, code: 1, unsure: 1 },
      not_from_a_page: 3,
    }),
    person(CLEO),
  ],
  flags: [
    recorded(),
    recorded({
      by: BLAISE,
      from_page: false,
      id: "two",
      title: "The model",
      status: "code",
      note: "",
    }),
    recorded({ by: BLAISE, from_page: false, id: "three", title: "Smith 2020", status: "unsure" }),
  ],
};

export const APPROVALS: Approval[] = [
  { name: ADA, state: "approved", approved_on: "2026-12-30" },
  { name: BLAISE, state: "earlier", approved_on: "2026-12-21" },
  { name: CLEO, state: "none", approved_on: null },
];

export const PAGES: Pages = {
  refused: null,
  to: ADA,
  pages: [
    { by: ADA, path: "C:\\papers\\論文\\checks\\check-ada-example.html" },
    { by: CLEO, path: "C:\\papers\\論文\\checks\\check-cleo.html" },
  ],
  ...{ left_out: [], works: [], for_coauthors_only: false, in_git: [], notes: [] },
};

export const given = (more: Partial<Given> = {}): Given => ({
  ...{ id: "one", title: "2.6 — lit.background.ror", status: "ok", note: "" },
  ...{ became: "counts", why: null, at: "2026-12-30T18:30:02+09:00", replaces: null },
  ...more,
});

/** What the engine counts of these answers. */
const countsOf = (answers: readonly Given[]) => {
  const counts = { counts: 0, changed: 0, gone: 0, already: 0, "not-recorded": 0 };
  for (const { became } of answers) counts[became] += 1;
  return counts;
};

export const returned = (more: Partial<Returned> = {}): Returned => {
  const answers = more.answers ?? [
    given(),
    given({ id: "two", title: "Smith 2020", status: "wrong", note: "it is another cohort" }),
  ];
  return {
    ...{ file: "C:\\back\\answers-ada.json", by: ADA, says_by: ADA },
    ...{ author: true, orcid_differs: false, comments: [], screened: { said: [] } },
    page: {
      built_for: ADA,
      built_on: "2026-12-29T18:21:48+09:00",
      file: "checks/check-ada-example.html",
      asks_now: true,
    },
    ...more,
    answers,
    counts: countsOf(answers),
  };
};

export const PRINT = "1acbf0747b736a54";
export const look = (more: Partial<Look> = {}): Look => ({
  ...{ refused: null, written: false, fingerprint: PRINT, files: [returned()], notes: [] },
  ...more,
});

const of =
  (schema: string) =>
  (told: object, exit = 0) =>
    done({ schema: `manuscript-guard/${schema}/1`, ...told }, exit);
export const stands: (told: Standing, exit?: number) => Outcome = of("checker-status");
export const makes: (told: Pages, exit?: number) => Outcome = of("checker-build");
export const looks: (told: Look, exit?: number) => Outcome = of("checker-import");
export const approved = (authors = APPROVALS): Outcome => of("approve")({ authors });

/** A comment made in Word, with no answer yet. */
export const comment = (more: Partial<Comment> = {}): Comment => ({
  ...{ id: "c1", severity: "comment", finding: "Is this the whole cohort?", date: null },
  ...{ block: "paragraph", anchored: "the 1,204 patients", paragraph: "as-filed" },
  ...{ at: { file: "manuscript/methods.md", line: 12 }, on_the_page: false },
  ...{ resolved_in_word: false, replies: [], answered: false, answer: null, findings: [] },
  ...more,
});

export const commented = (more: Partial<Commented> = {}): Commented => {
  const raised = more.raised ?? [comment()];
  return {
    ...{ file: "reviews/comments/ada-example-manuscript.yaml", digest: "a".repeat(64) },
    ...{ commenter: ADA, document: "manuscript", filed_on: "2026-12-30", findings: [] },
    counts: { raised: raised.length, open: raised.filter((one) => !one.answered).length },
    ...more,
    raised,
  };
};

/** What `review --json` prints of a paper that no panel has read. */
export const reviews = (comments: readonly Commented[], exit = 0): Outcome =>
  of("review-rounds")(
    {
      ...{ rounds_required: 0, rounds_complete: 0, not_printed: null },
      rounds: [],
      comments,
      findings: [],
    },
    exit,
  );

/** The paper's text with nothing typed in it that is not saved. */
export const SAVED: InText = {
  text: { subscribe: () => () => {}, unsaved: [], save: async () => true, toUnsaved: () => {} },
  write: () => {},
};

/** The engine's `import`, which can be held to what was shown. */
export const IMPORTS: Command = {
  ...command("import", "take a Word file back"),
  arguments: {
    type: "object",
    properties: {
      document: { type: "string", "x-argv": { position: 0 } },
      agreed: { type: "string", "x-argv": { option: "--agreed" } },
    },
    additionalProperties: false,
    required: ["document"],
  },
};

export const change = (more: Partial<Change> = {}): Change => ({
  ...{ paragraph: "mg-p-main-2", file: "manuscript/main.md", line: 12, moved: false, plain: [] },
  was: "We followed {{results.n}} patients for a year.",
  now: "We followed {{results.n}} patients for two years.",
  ...more,
});

export const noted = (more: Partial<Noted> = {}): Noted => ({
  ...{ key: "c1", by: BLAISE, date: "2026-12-30T09:00:00Z", text: "Is this the whole cohort?" },
  ...{ words: "patients", file: "manuscript/main.md", line: 12, round: null, replies: [] },
  ...more,
});

/** What a Word file brings: a change by the one, and a comment by the other. */
export const brings = (more: Partial<WordLook> = {}): WordLook => ({
  ...{ applied: false, agreed: null, fingerprint: PRINT, part: "main", refused: null },
  ...{ screened: { said: [] }, changed_by: [ADA], changes: [change()], left: [] },
  ...{ comments: [noted()], suggestions: [], answers: [], reference_replies: [], notes: [] },
  records: [
    {
      ...{ file: "review/comments/manuscript-1/blaise-sample.yaml", new: ["c1"], extended: [] },
      ...{ kept: 0, reworded: [], refused: null },
    },
  ],
  ...more,
});
export const wrote = (more: Partial<WordLook> = {}): WordLook =>
  brings({ applied: true, agreed: true, fingerprint: null, ...more });
export const inWord: (told: WordLook, exit?: number) => Outcome = of("import");
