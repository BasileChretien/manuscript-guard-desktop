// The co-authors of each paper whose page was opened since the app began: where the checking of each
// stands, which follows the paper's files, the pages that are made for them, and the files that they sent
// back. A file is looked at first, which writes nothing. What it says is recorded on the person's own yes,
// as they were shown it or not at all. Their comments are read and answered with the points of the panel's
// readers (panel.ts), since the engine says and writes both in one way.

import { samePath } from "../commands/paths.ts";
import type { Capabilities } from "../engine/capabilities.ts";
import { type Outcome, waitsAfter } from "../engine/client.ts";
import type { NotDone } from "../panel/models.ts";
import type { Panel } from "../panel/panel.ts";
import type { Project } from "../project/project.ts";
import type { Turns } from "../project/turns.ts";
import { Store } from "../settings/store.ts";
import {
  type Approval,
  approvalsOf,
  canHavePage,
  hasNew,
  type Look,
  lookOf,
  type Pages,
  pagesOf,
  type Standing,
  standingOf,
} from "./told.ts";
import { afterYes, askedOf, type CameInWord, IMPORTS, wordLookOf } from "./word-file.ts";

/** The engine's command that makes the pages and takes the answers. */
export const CHECKER = "checker";

/** Whether the engine can say what is in a file before it records it. Without that there is no such page. */
export const checksIn = ({ commands }: Pick<Capabilities, "commands">): boolean =>
  commands.some(
    ({ name, arguments: { properties } }) => name === CHECKER && "dry_run" in properties,
  );

type Engine = Pick<Turns, "run" | "own">;
/** The project that is open, whose files the page follows. */
export type Followed = Pick<Project, "state" | "subscribe">;

/** What reads the comments, and writes what is answered to them. */
export type Reviews = Pick<
  Panel,
  "wrote" | "answers" | "models" | "who" | "readings" | "held" | "busy" | "subscribe"
>;

/** Files that came back, and what is known of them. */
export interface Came {
  files: readonly string[];
  /** What the engine says of them, once it has. */
  look: Look | null;
  /** Why it said nothing, where that is so. */
  failed: NotDone | null;
  /** How the yes went. `changed`: something is not as it was shown, so nothing was recorded, and `look` is
   * how it is now. `not-known`: it can have been recorded. */
  went: "recorded" | "changed" | "refused" | "not-known" | null;
}

/** How the last making of pages went. */
export type Made = { pages: Pages } | { failed: NotDone };

export type Doing =
  "reading" | "making" | "looking" | "looking-in-word" | "recording" | "putting-in" | "answered";

export interface State {
  /** The last the engine said. It stays on the page until it says another. */
  standing: Standing | null;
  /** Null where it is not known who approved the paper. */
  approvals: readonly Approval[] | null;
  /** Why where they stand could not be read the last time. */
  failed: NotDone | null;
  /** What runs that the person asked for. It is `answered` once the engine has done it, and reads where
   * they stand after it. */
  doing: Doing | null;
  /** The command of an AI agent that this waits for, or `null` where it waits for none. */
  waitsFor: string | null;
  /** The names of those that a page is to be made for. */
  ticked: readonly string[];
  made: Made | null;
  came: Came | null;
  /** A Word file that came back, and what it brings. */
  inWord: CameInWord | null;
  /** One that the engine cannot show first, and has a tool for. */
  word: string | null;
  /** What came while another was being written. It is looked at once the person asks. */
  waiting: readonly string[] | null;
}

const NONE: State = {
  ...{ standing: null, approvals: null, failed: null, doing: null, waitsFor: null },
  ...{ ticked: [], made: null, came: null, inWord: null, word: null, waiting: null },
};

type Read = Partial<Pick<State, "standing" | "approvals" | "failed">>;

/** What a yes is at, until how it went is on the page. */
const WRITING: readonly (Doing | null)[] = ["recording", "putting-in", "answered"];

/** What can have begun to write before it ended with no answer. */
const UNANSWERED: readonly Outcome["kind"][] = ["late", "lost", "stopped"];

export class CoAuthorsOf extends Store<State> {
  readonly root: string;
  readonly reviews: Reviews;
  readonly #engine: Engine;
  /** Counts the changes of the files that are to be read, and those that were. */
  readonly #changes = { heard: 0, read: 0 };
  #isFollowing = false;
  #isOn = false;
  #showsWord = false;
  /** Whether there can be other comments than those that were last read. */
  #isDue = false;
  /** Ends once all that the person asked for is done. One thing goes after another. */
  #last: Promise<void> = Promise.resolve();

  constructor(engine: Engine, root: string, reviews: Reviews) {
    super(NONE);
    this.#engine = engine;
    this.reviews = reviews;
    this.root = root;
  }

  /** The person comes to the page. It follows the project's files until what this gives is called.
   * `showsWord`: the engine can say what a Word file brings before any of it is written. */
  enter(project: Followed, { showsWord = false } = {}): () => void {
    let heard = project.state.changes;
    this.#showsWord = showsWord;
    this.#isOn = true;
    this.#isDue = true;
    const unfollow = project.subscribe(() => {
      const { changes, changing } = project.state;
      if (changing || changes === heard) return;
      heard = changes;
      this.#changes.heard += 1;
      void this.#follow();
    });
    const { wrote, answers } = this.reviews;
    const leaves = [unfollow, ...[wrote, answers].map((one) => one.subscribe(this.#readComments))];
    void this.look();
    return () => {
      this.#isOn = false;
      for (const leave of leaves) leave();
      // The person was led to the tool for it, or has left it.
      this.become({ word: null });
    };
  }

  /** Reads where they stand, since the person came or asked. */
  readonly look = async (): Promise<void> => {
    if (this.state.doing) return;
    this.#isDue = true;
    await this.#next("reading", async () => this.become(await this.#read("run")));
  };

  /** A page is to be made for exactly these. */
  tick(names: readonly string[]): void {
    this.become({ ticked: names });
  }

  /** Those of the ticked that a page can be made for, as the authors are now. */
  get chosen(): string[] {
    const { standing, ticked } = this.state;
    const can = (standing?.people ?? []).filter(canHavePage).map(({ by }) => by);
    return can.filter((name) => ticked.includes(name));
  }

  /** Makes a page for each that is ticked. */
  async make(): Promise<void> {
    const { chosen } = this;
    if (chosen.length === 0 || !this.#isFree()) return;
    const everyone = (this.state.standing?.people ?? []).filter(canHavePage).map(({ by }) => by);
    this.become({ made: null });
    await this.#next("making", async () => {
      const values = { verb: "build", json: true, ...forThese(chosen, everyone) };
      const done = await this.#run("run", CHECKER, values);
      const pages = pagesOf(done.outcome);
      const isMade = pages !== null && pages.refused === null;
      this.become({
        doing: "answered",
        made: pages ? { pages } : { failed: done },
        ...(isMade && { ticked: [] }),
      });
      this.become(await this.#read("run"));
    });
  }

  /** Takes what a co-author sent back: a Word file, or files of answers. */
  take(files: readonly string[]): void {
    const [first] = files;
    if (first === undefined) return;
    // How the yes went, and what is left to do by hand, would not be seen where this took its place.
    const waits = WRITING.includes(this.state.doing);
    this.become({ waiting: waits ? files : null });
    if (waits) return;
    if (!isWord(first)) void this.bring(files);
    else if (this.#showsWord) void this.bringWord(first);
    else this.become({ word: first });
  }

  /** Looks at files that came back. It writes nothing. */
  async bring(files: readonly string[]): Promise<void> {
    if (files.length === 0) return;
    this.become({ came: { files, look: null, failed: null, went: null }, word: null });
    await this.#next("looking", async () => {
      // Others can have come meanwhile, which are then looked at in their place.
      if (this.state.came?.files !== files) return;
      const done = await this.#run("run", CHECKER, { ...importOf(files), dry_run: true });
      if (this.state.came?.files !== files) return;
      const look = lookOf(done.outcome);
      this.become({ came: { files, look, failed: look ? null : done, went: null } });
    });
  }

  /** Asks what a Word file brings. It writes nothing. `isForced`: its changes are read although the paper
   * has changed since it was made. */
  async bringWord(file: string, isForced = false): Promise<void> {
    const came: CameInWord = { file, isForced, look: null, failed: null, went: null };
    this.become({ inWord: came });
    await this.#next("looking-in-word", async () => {
      if (this.state.inWord !== came) return;
      const done = await this.#run("run", IMPORTS, askedOf(came));
      if (this.state.inWord !== came) return;
      const look = wordLookOf(done.outcome);
      this.become({ inWord: { ...came, look, failed: look ? null : done } });
    });
  }

  /** Writes what was shown of the Word file. To be called on the person's own yes, and by nothing else. */
  async putIn(): Promise<void> {
    const { inWord } = this.state;
    const agreed = inWord?.look?.fingerprint ?? null;
    if (!inWord || agreed === null || !this.#isFree()) return;
    await this.#next("putting-in", async () => {
      const values = { ...askedOf(inWord), apply: true, agreed };
      const done = await this.#run("run", IMPORTS, values);
      this.become({ doing: "answered" });
      this.#isDue = true;
      const isUnanswered = UNANSWERED.includes(done.outcome.kind);
      // How it went is told whatever came meanwhile.
      this.become({ inWord: afterYes(inWord, done, isUnanswered) });
      this.become(await this.#read("run"));
    });
  }

  /** Leaves the files that came back as they are, unless they are being recorded. */
  leave(): void {
    if (this.#isFree()) this.become({ came: null });
  }

  /** The same of the Word file. */
  leaveWord(): void {
    if (this.#isFree()) this.become({ inWord: null });
  }

  /** Records what was shown. To be called on the person's own yes to it, and by nothing else. */
  async record(): Promise<void> {
    const { came } = this.state;
    const agreed = came?.look?.fingerprint ?? null;
    if (!came || agreed === null || came.look?.written || !this.#isFree()) return;
    const { files } = came;
    await this.#next("recording", async () => {
      const done = await this.#run("run", CHECKER, { ...importOf(files), agreed });
      this.become({ doing: "answered" });
      this.#isDue = true;
      this.become({ came: cameOf(came, done) });
      this.become(await this.#read("run"));
    });
  }

  /** Whether nothing that writes is at work. */
  #isFree(): boolean {
    const { doing } = this.state;
    return doing === null || doing === "reading";
  }

  /** Does this once what was asked for before is done, and says from now on that it is being done. */
  #next(doing: Doing, work: () => Promise<void>): Promise<void> {
    this.become({ doing });
    const done = this.#last.then(work).then(() => {
      if (this.#last !== done) return;
      this.become({ doing: null });
      this.#readComments();
    });
    this.#last = done;
    return done;
  }

  /** Has the comments read where that is due, or where those of another paper were read since, once
   * nothing else that was asked for is at work. */
  readonly #readComments = (): void => {
    const { wrote, answers } = this.reviews;
    if (!this.#isOn || this.state.doing || wrote.busy || answers.busy) return;
    if (!this.#isDue && wrote.state.folder === this.root) return;
    this.#isDue = false;
    void wrote.look(this.root);
  };

  /** The same after a change of the files. Nobody asked for it, so it holds nothing up where it can. */
  #followComments(): void {
    const { wrote, answers } = this.reviews;
    if (!wrote.busy && !answers.busy && wrote.state.folder === this.root) {
      void wrote.again(this.root);
      return;
    }
    this.#isDue = true;
    this.#readComments();
  }

  /** Reads it again after a change of the files, which nobody asked for. */
  async #follow(): Promise<void> {
    if (this.#isFollowing) return;
    this.#isFollowing = true;
    while (this.#isOn && this.#changes.read !== this.#changes.heard) {
      const { heard } = this.#changes;
      const now = await this.#read("own");
      // It gave way to something that the person runs, and that can change the files too.
      if (now === null) continue;
      this.#changes.read = heard;
      this.become(now);
      this.#followComments();
    }
    this.#isFollowing = false;
  }

  /** Where they stand, or null where the app's own reading gave way to the person's. */
  async #read(whose: "run"): Promise<Read>;
  async #read(whose: "own"): Promise<Read | null>;
  async #read(whose: keyof Engine): Promise<Read | null> {
    const stood = await this.#run(whose, CHECKER, { verb: "status", json: true });
    if (whose === "own" && stood.outcome.kind === "stopped") return null;
    const standing = standingOf(stood.outcome);
    if (!standing) return { failed: stood };
    const { outcome } = await this.#run(whose, "approve", { json: true });
    if (whose === "own" && outcome.kind === "stopped") return null;
    return { standing, approvals: approvalsOf(outcome), failed: null };
  }

  async #run(
    whose: keyof Engine,
    command: string,
    values: Readonly<Record<string, unknown>>,
  ): Promise<NotDone> {
    let said = "";
    const running = this.#engine[whose](
      { command, values, folder: this.root },
      (event) => {
        if (event.kind === "output") said += event.stream === "stderr" ? event.text : "";
        else if (whose === "run") this.become({ waitsFor: waitsAfter(event) });
      },
      () => {},
    );
    const outcome = await running.ended;
    if (whose === "run") this.become({ waitsFor: null });
    return { outcome, said };
  }
}

const isWord = (file: string) => /\.docx$/i.test(file);

const importOf = (files: readonly string[]) => ({ verb: "import", answers: files, json: true });

/** How the engine is told whom a page is for. It makes one, or those of all but some. */
function forThese(chosen: readonly string[], everyone: readonly string[]) {
  const [name] = chosen;
  if (chosen.length === 1) return { name };
  const rest = everyone.filter((one) => !chosen.includes(one));
  return { every: true, ...(rest.length > 0 && { leave_out: rest }) };
}

/** What is known of the files once the person has said yes. */
function cameOf(came: Came, done: NotDone): Came {
  const look = lookOf(done.outcome);
  if (look) {
    const went = look.refused?.code === "not-agreed" ? "changed" : "refused";
    // Notes that could not be kept are refused beside them, in `files`, and the import is not: the engine
    // says that it wrote, of a file with nothing else too.
    const isRecorded = look.written && look.refused === null && hasNew(look);
    return { ...came, look, failed: null, went: isRecorded ? "recorded" : went };
  }
  // With nothing known of it, what was shown is no longer what a yes would be to.
  if (UNANSWERED.includes(done.outcome.kind))
    return { ...came, look: null, failed: done, went: "not-known" };
  return { ...came, failed: done, went: "refused" };
}

export class CoAuthors {
  readonly #engine: Engine;
  readonly #reviews: Reviews;
  #all: readonly CoAuthorsOf[] = [];
  /** The paper whose co-authors the person is at, to whom what is dropped on the window goes. */
  here: CoAuthorsOf | null = null;

  constructor(engine: Engine, reviews: Reviews) {
    this.#engine = engine;
    this.#reviews = reviews;
  }

  /** Those of the paper in this folder, the same as long as the app runs. */
  of(root: string): CoAuthorsOf {
    const known = this.#all.find((one) => samePath(one.root, root));
    if (known) return known;
    const made = new CoAuthorsOf(this.#engine, root, this.#reviews);
    this.#all = [...this.#all, made];
    return made;
  }
}
