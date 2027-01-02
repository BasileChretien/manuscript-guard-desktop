// What the engine's `review --figures --json` says of the figures of a paper, for the tests of the page
// where a person looks at them, and the engine's `figure/finish`. The contract test holds both to the
// engine.

import type { Answer, TextRequest } from "../../src/engine/client.ts";
import type { Finished } from "../../src/engine/figure-reading.ts";
import { done, settled } from "./ai-use.ts";
import { command } from "./shell.ts";

export const QUESTIONS = [
  { id: "values-match-results", asks: "every number shown matches the results file" },
  {
    id: "readable-and-accessible",
    asks: "legible at print size, and not dependent on colour alone",
  },
];

const digest = (digit: string) => digit.repeat(64);
export const [FIRST, SECOND] = [digest("a"), digest("b")];

/** A reading by somebody, who has nothing against the picture but for what a test says otherwise. */
export const reading = (otherwise: object = {}) => ({
  ...{ by: "Bo Sample", on: "2027-01-01", verdict: "pass", content_sha256: FIRST },
  checks: QUESTIONS.map(({ id }) => ({ id, ok: true, note: `seen for ${id}` })),
  ...{ raised: [] as object[] },
  ...otherwise,
});

/** A figure at which nobody has looked, but for what a test says otherwise. */
export const figure = (name: string, otherwise: object = {}) => ({
  ...{ name: `${name}.svg`, file: `figures/${name}.svg`, outside: false },
  ...{
    files: [`figures/${name}.pdf`, `figures/${name}.svg`],
    placed: "bound",
    supplementary: false,
  },
  content_sha256: FIRST,
  legend: { text: `The ${name} of people who do not exist.`, file: "manuscript/main.md", line: 12 },
  ...{ alt: null as string | null, alt_file: `figures/${name}.guard.yaml` },
  ...{ state: "unread", review_file: `figures/${name}.review.yaml`, reading: null, earlier: [] },
  findings: [unread(name)] as object[],
  ...otherwise,
});
export const finding = (code: string, message: string, otherwise: object = {}) => ({
  ...{ gate: "G10", code, severity: "info", key: `G10|${code}|${message}`, message },
  ...otherwise,
});
const unread = (name: string) =>
  finding("figure-unreviewed", `nobody has looked at ${name}.svg`, { severity: "fail" });

/** One at which somebody has looked. */
export const looked = (name: string, its: object = {}, otherwise: object = {}) =>
  figure(name, { state: "passed", reading: reading(its), findings: [], ...otherwise });

export const AGES = figure("ages");
export const FLOW = looked("flow");

export const told = (...figures: object[]) => ({
  ...{ schema: "manuscript-guard/figures/1", tool_version: "0.2.585" },
  ...{ project: "C:/papers/論文", stage: "drafting", questions: QUESTIONS, figures },
});
export const says = (...figures: object[]) => done(told(...figures));

/** The engine's `figure/finish`, which holds each request until the test answers it. */
export function filing() {
  const asked: { look: boolean; reading: Finished & { schema: string }; folder: string }[] = [];
  const waiting: ((answer: Answer) => void)[] = [];
  const text = (request: TextRequest, params: object): Promise<Answer> => {
    if (request !== "figure/finish") throw new Error(`no test here asks for ${request}`);
    const { promise, resolve } = Promise.withResolvers<Answer>();
    asked.push(params as (typeof asked)[number]);
    waiting.push(resolve);
    return promise;
  };
  const answers = (answer: Answer) => {
    waiting.shift()?.(answer);
    return settled();
  };
  const refuses = (code: number, said: string) =>
    answers({ kind: "refused", code, said, data: null });
  const gives = (earlier: string | null = null) => {
    const last = asked.at(-1);
    const file = last?.reading.figure.replace(/\.\w+$/, ".review.yaml");
    return answers({ kind: "given", value: { file, filed: !last?.look, earlier } });
  };
  return { asked, text, answers, refuses, gives };
}

const flag = (option: string) => ({
  ...{ type: "boolean", default: false },
  "x-argv": { option, sets: true },
});
/** The engine's `review`, with what the page gives it. */
export const REVIEWS = {
  ...command("review", "open a review round, or file a reading"),
  arguments: {
    ...{ type: "object", additionalProperties: false, required: [] },
    properties: { figures: flag("--figures"), json: flag("--json") },
  },
  ...{ undeclared: [], effects: [] },
};
