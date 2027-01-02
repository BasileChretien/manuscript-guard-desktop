// What the engine's `checklist --json` says of the reporting guidelines of a paper, for the tests of the page
// where their items are answered. The contract test holds it to the engine.

import { done } from "./ai-use.ts";
import { command } from "./shell.ts";

export const NAME = "INVENT-2026";

const finding = (code: string, message: string, otherwise: object = {}) => ({
  ...{ gate: "G5", code, severity: "info", key: `G5|${code}|${message}`, message },
  ...otherwise,
});

/** An item that the paper does not answer, but for what a test says otherwise. */
export const item = (id: string, topic: string, otherwise: object = {}) => ({
  ...{ id, section: null as string | null, topic, text: `Tell the readers of ${topic}.` },
  ...{ applies_to: [] as string[], clarification: null as string | null, options: [] as object[] },
  ...{ state: "unanswered", where: null as string | null, quote: null as string | null },
  ...{ not_applicable: null as string | null, note: topic, findings: [] as object[] },
  fingerprint: `${id} at first`,
  ...otherwise,
});
/** One that is answered with words of the paper. */
export const answered = (id: string, topic: string, quote: string, otherwise: object = {}) =>
  item(id, topic, {
    ...{ state: "answered", where: "Results", quote, fingerprint: `${id} once answered` },
    ...otherwise,
  });

const ABOUT = {
  ...{ long_name: "Guideline for papers about people who do not exist", version: "2026" },
  ...{ applies_to: "Invented papers", source_url: "https://guideline.invalid/" },
  ...{ retrieved_on: "2027-01-02", licence: "CC BY 4.0, as its invented document says." },
};

/** A guideline whose items are here. */
export const list = (items: object[], otherwise: object = {}) => ({
  ...{ name: NAME, ...ABOUT, kind: "guideline", superseded_by: null as string | null },
  ...{ state: "open", can_fetch: false, file: `reporting/${NAME}.yaml` as string | null },
  ...{ findings: [] as object[], items },
  ...otherwise,
});
/** One whose items are not here yet. */
export const AWAY = list([], {
  ...Object.fromEntries(Object.keys(ABOUT).map((key) => [key, null])),
  ...{ state: "not-retrieved", can_fetch: true, file: null },
  findings: [finding("checklist-not-retrieved", "its item list has not been retrieved")],
});

export const ITEMS = [
  item("1", "the title", { section: "Title" }),
  item("2a", "the setting", { section: "Methods", applies_to: ["cohort"] }),
  item("2b", "the mean", { section: "Methods" }),
];

export const told = (...checklists: object[]) => ({
  ...{ schema: "manuscript-guard/checklist/1", tool_version: "0.2.584" },
  ...{ project: "C:/papers/論文", stage: "drafting", findings: [] as object[], checklists },
});
export const says = (...checklists: object[]) => done(told(...checklists));
/** What it says once it wrote this one. */
export const wrote = (one: object, otherwise: object = {}) =>
  done({ ...told(list([one], otherwise)), written: { changed: true, instead: null } });
export { finding };

const argument = (name: string) => ({
  ...{ type: "string", "x-kind": "text" },
  "x-argv": { option: `--${name}` },
});
const takes = (...names: string[]) => ({
  arguments: {
    type: "object",
    properties: Object.fromEntries(names.map((name) => [name, argument(name)])),
  },
});
/** The engine's three commands, with what the page gives them. */
export const COMMANDS = [
  {
    ...command("checklist", "answer a reporting guideline"),
    ...takes(
      "guideline",
      "json",
      "item",
      "quote",
      "where",
      "not_applicable",
      "take_back",
      "agreed",
    ),
  },
  { ...command("fetch", "download a guideline"), ...takes("guideline") },
  { ...command("transcribe", "build a checklist"), ...takes("guideline") },
];
