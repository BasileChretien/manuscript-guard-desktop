// A person who reads the paper in a test: an engine that says who reads, what was written and what the
// results are at once, the paper's text, and what is filed.

import type { Answer, Job, JobEvent, Outcome } from "../../src/engine/client.ts";
import type { Finished } from "../../src/engine/finished.ts";
import { Panel } from "../../src/panel/panel.ts";
import { PaperToRead } from "../../src/panel/paper-to-read.ts";
import type { Told } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import type { ProjectStore } from "../../src/respond/kept-text.ts";
import { Providers } from "../../src/settings/providers.ts";
import { StandInKeys } from "./keys.ts";
import { StandInStore } from "./letters.ts";
import { done, FOLDER } from "./panel-answers.ts";
import { panelParts } from "./panel-parts.ts";
import { digest, TOLD } from "./panel-rounds.ts";
import { OUTSIDER, PANEL } from "./panel-who.ts";
import { USABLE } from "./usable.ts";
import { editors, MAIN, StandInTexts } from "./writing.ts";

export const COUNTED = "We counted 412 reports of the event.";
export const AGED = "They were {{results.age.mean}} years old [@smith2020].";
export const WHICH = { folder: FOLDER, round: 2, reviewer: OUTSIDER.id };

/** The paper's files, and what is filed of it. */
export class StandInPaper extends StandInTexts {
  /** What was asked of `reading/finish`, in order. */
  readonly finished: { reading: Finished; look: boolean }[] = [];
  /** What becomes of the words of each point, where that is not that they are found. */
  quotes: readonly ({ quote: string | null; words: number | null } | undefined)[] = [];
  notPrinted: string | null = null;

  constructor() {
    super();
    this.files.set(MAIN, `# Methods\n\n${COUNTED} ${AGED}\n`);
  }

  readonly asks = async (request: string, params: object): Promise<Answer> => {
    if (request !== "reading/finish") return this.text(request, params);
    await this.holds.get(request);
    const { reading, look } = params as { reading: Finished; look: boolean };
    this.finished.push({ reading, look });
    const instead = this.instead.get(request);
    this.instead.delete(request);
    if (instead) return instead;
    const findings = reading.findings.map(({ quote }, at) => ({
      id: `r2-${at + 1}`,
      ...{ quote: quote === undefined ? null : "found", words: null },
      ...this.quotes[at],
    }));
    const file = `review/round-${reading.round}/${reading.reviewer}.yaml`;
    return {
      kind: "given",
      value: { file, filed: !look, findings, not_printed: this.notPrinted },
    };
  };
}

/** An engine that ends each job at once. */
export function prompt() {
  const jobs: Job[] = [];
  const said = {
    panel: PANEL as object,
    told: { ...TOLD } as Told,
    results: done({ results: USABLE.results }) as Outcome,
    references: done({ references: USABLE.works }) as Outcome,
    /** Instead of what the readers wrote, once. */
    instead: null as Outcome | null,
    /** How often what the app asks by itself gives way first. */
    gaveWay: 0,
  };
  const outcomeOf = ({ command, values }: Job): Outcome => {
    if (command === "read" && said.gaveWay > 0) {
      said.gaveWay -= 1;
      return { kind: "stopped", isUnbegun: true };
    }
    if (command === "read") return values.what === "results" ? said.results : said.references;
    if (values.panel) return done(said.panel);
    const { instead } = said;
    said.instead = null;
    return instead ?? done(said.told);
  };
  const run = (job: Job, _on: (event: JobEvent) => void) => {
    jobs.push(job);
    return { ended: Promise.resolve(outcomeOf(job)), stop: () => {} };
  };
  return { run, jobs, said };
}

export function personPage(store: ProjectStore = new StandInStore()) {
  const engine = prompt();
  const texts = new StandInPaper();
  const { edit, made } = editors();
  const turns = new Turns(engine);
  const panel = new Panel(
    turns,
    new Providers(turns, new StandInKeys()),
    panelParts({ reading: { text: texts.asks, edit, store } }),
  );
  const { readings, who, wrote } = panel;
  const opens = (name = "Li Wei") => readings.open(FOLDER, 2, OUTSIDER, name);
  const paper = (): PaperToRead => {
    const { paper: shown } = readings.state;
    if (!(shown instanceof PaperToRead)) throw new Error(JSON.stringify(shown));
    return shown;
  };
  /** The person selects these words of the main file. */
  const selects = (words: string) => {
    const sheet = paper().sheet(MAIN, "The text");
    const editor = made.find((one) => one === sheet);
    const from = editor?.text.indexOf(words) ?? -1;
    if (!editor || from < 0) throw new Error(`no ${words}`);
    editor.select({ from, to: from + words.length });
    return paper().selected(MAIN);
  };
  const reading = () => {
    const one = readings.of(WHICH);
    if (!one) throw new Error("nothing is begun");
    return one;
  };
  /** One whole reading, about these words. */
  const reads = async (words = COUNTED) => {
    await opens();
    const key = readings.add(selects(words));
    readings.typeOf(key, { severity: "major", words: "Who counted?" });
    readings.type({ verdict: "minor-revision" });
  };
  return {
    ...{ jobs: engine.jobs, said: engine.said, texts, made, panel, readings, who, wrote, store },
    ...{ opens, paper, selects, reading, reads },
  };
}

/** The digest that the engine gives of the paper. */
export const DIGEST = digest("d");
