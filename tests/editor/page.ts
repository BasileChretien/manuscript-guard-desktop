// The editor on a page of its own, for its tests and for whoever tries it by hand.

import "../../src/styles/tokens.css";
import "./page.css";
import type { Format } from "../../src/engine/texts.ts";
import { SEVERITIES } from "../../src/findings/findings.ts";
import { Editor } from "../../src/write/editor.ts";
import type { Mark } from "../../src/write/found-in-text.ts";
import type { Offers } from "../../src/write/offers.ts";
import { readUsable } from "../../src/write/usable.ts";
import { USABLE } from "../support/usable.ts";

declare global {
  interface Window {
    trial: Trial;
  }
}

export interface Trial {
  editor: Editor;
  /** How often the person changed the text, and asked for it to be saved. */
  typed: number;
  saved: number;
  /** The finding the cursor is at. */
  at: Mark | null;
  /** The result or the work the cursor is at. */
  named: string | null;
  /** Shows what the codes stand for, with this mean, or shows them as they are written. */
  use: (mean?: string | null) => void;
  /** Has every number of two figures or more be a finding, as the live checks do in their own time. */
  find: () => void;
  /** What was before the cursor on its line each time the engine was asked for a list, and how long it
   * takes to answer. */
  asked: string[];
  takes: number;
  /** Whether each name comes after another that begins with it. */
  hasLonger: boolean;
  /** What the content policy refused. */
  refused: string[];
  /** Puts another text in the editor's place, as a page that opens another file does. */
  open: (text: string, format?: Format, isRead?: boolean) => void;
}

const MARKDOWN = `# 結果 (Results)

Of 120 patients, **{{results.improved.n}}** improved, as was found before [@smith2020; @tanaka2021].
平均年齢は{{results.age.mean}}歳であった。

- a first point
- a second point, with *stress* on a word

A last paragraph. <!-- a note to a co-author -->
`;
const LATEX = `\\section{Results}
Of 120 patients, \\mg{results.improved.n} improved \\cite{smith2020}. % a note
\\textbf{平均年齢}は\\mg{results.age.mean}歳であった。
`;

const at = (id: string): HTMLElement => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`the page has no #${id}`);
  return element;
};

const refused: string[] = [];
document.addEventListener("securitypolicyviolation", (event) =>
  refused.push(`${event.violatedDirective} ${event.sourceFile}:${event.lineNumber}`),
);

const begin = (text: string, format: Format, isRead = false): Editor => {
  const editor = new Editor({
    text,
    isRead,
    format,
    label: "The text of the paper",
    typed: () => {
      trial.typed += 1;
      show();
    },
    save: () => {
      trial.saved += 1;
      at("said").textContent = `Save was asked for (${trial.saved}).`;
    },
    at: (mark) => {
      trial.at = mark;
    },
    names: (of) => {
      trial.named = of?.name ?? null;
      at("said").textContent = trial.named;
    },
    offers: async (text, at) => {
      const before = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
      trial.asked.push(before);
      const offers = offered(before, at, format);
      await new Promise((resolve) => setTimeout(resolve, trial.takes));
      return offers;
    },
    offersLabel: "What can be put here",
  });
  editor.place(at("host"));
  return editor;
};

const show = () => {
  at("kept").textContent = trial.editor.text;
};

const latex = new URLSearchParams(location.search).get("format") === "latex";
/** Offers what the engine does, at the places where it does. */
function offered(before: string, at: number, format: Format): Offers | null {
  const [name, key] =
    format === "markdown"
      ? [/\{\{([^{}\n]*)$/.exec(before), /@([^\s@[\]();,]*)$/.exec(before)]
      : [/\\mg\{([^{}\n]*)$/.exec(before), /\\cite\{(?:[^{}\n]*,)?([^{},\n]*)$/.exec(before)];
  const closing = format === "markdown" ? "}}" : "}";
  const typed = name ?? key;
  if (!typed) return null;
  const listed = (name ? USABLE.results : USABLE.works).flatMap((one) =>
    trial.hasLonger ? [{ ...one, name: `${one.name}a` }, one] : [one],
  );
  const all = listed.map(({ name: called, shown, title }) => ({
    ...{ name: called, shown: shown ?? "", about: `${title ? `${title}\n` : ""}From a file` },
    ...{ searched: [called, shown, title].join(" "), text: name ? called + closing : called },
  }));
  return { from: at - (typed[1] ?? "").length, to: at, all, works: !name };
}

const trial: Trial = {
  editor: begin(latex ? LATEX : MARKDOWN, latex ? "latex" : "markdown"),
  typed: 0,
  saved: 0,
  at: null,
  named: null,
  asked: [],
  takes: 0,
  hasLonger: false,
  use: (mean = "63.4") => {
    const results = USABLE.results.map((one) =>
      one.name === "results.age.mean" ? { ...one, shown: mean } : one,
    );
    trial.editor.use(mean === null ? null : readUsable({ ...USABLE, results }));
  },
  find: () => {
    const { text } = trial.editor;
    const marks = [...text.matchAll(/\d{2,}/g)].map((one, at) => ({
      from: one.index,
      to: one.index + one[0].length,
      severity: SEVERITIES[at % SEVERITIES.length] ?? "fail",
    }));
    trial.editor.mark(text, marks);
  },
  refused,
  open: (text, format = "markdown", isRead = false) => {
    trial.editor.end();
    trial.editor = begin(text, format, isRead);
    show();
  },
};
window.trial = trial;
show();
