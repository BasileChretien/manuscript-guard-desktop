// The papers whose text was opened since the app began, and what was typed before that and never saved.
// There is one for the whole app, beside the session.

import { samePath } from "../commands/paths.ts";
import type { EngineClient } from "../engine/client.ts";
import type { LiveChecks } from "../engine/live.ts";
import { Texts } from "../engine/texts.ts";
import type { Finding } from "../findings/findings.ts";
import type { Project, ProjectState } from "../project/project.ts";
import { saidOf } from "../shell/audit-files.ts";
import type { Aside, Copy, HeldCopies } from "./aside.ts";
import type { Edit } from "./open-text.ts";
import { Paper, type PaperParts } from "./paper.ts";
import { safetyCopies } from "./unsaved.ts";

/** For how long the copies that cannot be had are asked for again by itself, and how often, in
 * milliseconds. An antivirus or a backup that has one is done with it before that. */
const ASKED_FOR = 5000;
const EACH = 250;
/** How often the numbers are asked for while files go on changing. */
export const MEANWHILE = 5_000;

/** What is known of the text that was not saved before this start of the app. */
export interface Before {
  /** How many copies of it are damaged. */
  unread: number;
  /** How many another program still had when they were asked for long enough. */
  busy: number;
  /** Why none could be had, in all that time. While one of these two is so, no text is opened until
   * the person says so: to type on it would take away what nobody has seen. */
  fault: string | null;
  /** Whether they are being asked for again. */
  looking: boolean;
}

export class Writing {
  /** What reads the text as it is typed. */
  readonly live: LiveChecks;
  readonly #parts: PaperParts;
  readonly #copies: HeldCopies;
  readonly #told = new Set<() => void>();
  #papers: readonly Paper[] = [];
  #before: readonly Copy[] = [];
  #state: Before = { unread: 0, busy: 0, fault: null, looking: false };
  /** Settled once all there is of before is known, or the person goes on without. */
  readonly #known = Promise.withResolvers<void>();
  #isKnown = false;
  #changes = 0;
  #project: Pick<Project, "saving"> | null = null;
  /** What the check found in the project that is open, in its files as they are now. */
  #found: { root: string; findings: readonly Finding[] } | null = null;
  /** The project whose page for writing the person is at. The window can lose its pages with the
   * engine, and comes back to this one. */
  on: string | null = null;

  constructor(
    engine: Pick<EngineClient, "text">,
    copies: HeldCopies,
    aside: Aside,
    live: LiveChecks,
    edit: Edit,
  ) {
    this.live = live;
    this.#copies = copies;
    const before = {
      known: this.#known.promise,
      isKnown: () => this.#isKnown,
      of: (project: string) => this.#before.filter((one) => samePath(one.project, project)),
      forget: (copy: Copy) => {
        this.#before = this.#before.filter((one) => one !== copy);
        this.#tell();
      },
    };
    const safety = safetyCopies(copies);
    const saving = (root: string) => this.#project?.saving(root) ?? (() => {});
    this.#parts = { texts: new Texts(engine), safety, aside, live, edit, before, saving };
    this.lookAgain();
  }

  /** Counts what has changed, for who draws from it. */
  readonly changes = (): number => this.#changes;

  readonly subscribe = (told: () => void): (() => void) => {
    this.#told.add(told);
    return () => this.#told.delete(told);
  };

  get before(): Before {
    return this.#state;
  }

  /** Asks for the copies of before, and again while they cannot all be had, for a while. */
  lookAgain(): void {
    if (!this.#state.looking && !this.#isKnown) void this.#look();
  }

  /** The person wants the text without the copies that cannot be had. */
  goOn(): void {
    this.#know({ ...this.#state, busy: 0, fault: null, looking: false });
  }

  /** Has at once a copy made of all that is typed and in none: the window is about to close. A save that
   * runs then changes what is in no file, and which file it was typed on. The engine may never end it,
   * so it is waited for with the copies made. */
  async keepNow(): Promise<void> {
    await this.#parts.safety.now();
    await Promise.all(this.#papers.map((one) => one.saved()));
    await this.#parts.safety.now();
  }

  /** The text of the project in this folder, the same as long as the app runs. */
  of(root: string): Paper {
    const known = this.#papers.find((one) => samePath(one.root, root));
    if (known) return known;
    const paper = new Paper(root, this.#parts);
    paper.subscribe(this.#tell);
    if (this.#found && samePath(this.#found.root, root)) paper.checked(this.#found.findings);
    this.#papers = [...this.#papers, paper];
    return paper;
  }

  /** The person comes to the page for writing of the project in this folder. */
  enter(root: string): void {
    this.on = root;
    this.live.begin(root);
  }

  /** Looks at the text of the project that is open each time something in its folder has changed, and has
   * what the check finds in it stand in the text. */
  follow(project: Pick<Project, "state" | "subscribe" | "saving">): () => void {
    this.#project = project;
    let { changes: heard, doing: did } = project.state;
    let meanwhile: ReturnType<typeof setInterval> | undefined;
    const open = () => {
      const { next } = project.state;
      return next ? this.#papers.find((one) => samePath(one.root, next.root)) : undefined;
    };
    this.#hold(project.state);
    const leave = project.subscribe(() => {
      this.#hold(project.state);
      const { changes, changing, doing, next } = project.state;
      // In a folder that nobody can watch, a look at it is all that says that the files may be others,
      // whatever it gave.
      const hasLooked = did !== null && doing === null;
      did = doing;
      if (changing) {
        // An analysis can write its results first, and go on for long.
        meanwhile ??= setInterval(() => open()?.usable.askOn(), MEANWHILE);
        return;
      }
      clearInterval(meanwhile);
      meanwhile = undefined;
      const isChanged = changes !== heard;
      heard = changes;
      const paper = open();
      if (isChanged || hasLooked) void paper?.usable.ask();
      if (!isChanged || !next) return;
      this.live.changed();
      if (paper?.state.files) void paper.look();
      // The page has shown why there is no list, and what was wrong may have been put right.
      else if (paper?.state.failed) void paper.enter();
    });
    return () => {
      clearInterval(meanwhile);
      leave();
    };
  }

  #hold({ folder, next, report, old }: ProjectState): void {
    const root = folder === null ? null : (next?.root ?? folder);
    const { project } = this.live;
    if (project !== null && (root === null || !samePath(root, project))) this.live.leave();
    if (root === null) this.#found = null;
    else {
      const findings = report && !old.check ? report.findings : null;
      this.#found = findings && { root, findings };
      this.#papers.find((one) => samePath(one.root, root))?.checked(findings);
    }
  }

  async #look(): Promise<void> {
    this.#state = { ...this.#state, looking: true };
    this.#tell();
    const until = Date.now() + ASKED_FOR;
    for (;;) {
      const now = await this.#held();
      // The person went on meanwhile, and what is typed since is not to be held to this.
      if (this.#isKnown) return;
      if (now.busy === 0 && now.fault === null) return this.#know(now);
      if (Date.now() >= until) {
        this.#state = now;
        return this.#tell();
      }
      this.#tell();
      await new Promise((resolve) => setTimeout(resolve, EACH));
    }
  }

  /** Asks for the copies once, and has those that are given. */
  async #held(): Promise<Before> {
    try {
      const { copies, unread, busy } = await this.#copies.held();
      if (!this.#isKnown) this.#before = copies;
      return { unread, busy, fault: null, looking: false };
    } catch (error) {
      return { unread: 0, busy: 0, fault: saidOf(error), looking: false };
    }
  }

  #know(state: Before): void {
    this.#state = state;
    this.#isKnown = true;
    this.#known.resolve();
    this.#tell();
  }

  readonly #tell = (): void => {
    this.#changes += 1;
    for (const told of this.#told) told();
  };
}
