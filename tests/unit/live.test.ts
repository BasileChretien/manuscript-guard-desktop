import "vscode-jsonrpc/node";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { END_AWAITED } from "../../src/engine/heard.ts";
import { LiveChecks, READ_WITHIN, type Reading } from "../../src/engine/live.ts";
import { StandInLive } from "../support/live.ts";
import { MAIN, MORE, ROOT } from "../support/writing.ts";

const TEXT = "# 結果\n\nOf 120 patients, 45 improved.\n";
const URI = `file:///C:/papers/${encodeURIComponent("論文")}/manuscript/main.md`;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
/** Has all happen that waits for nothing. */
const settle = () => vi.advanceTimersByTimeAsync(20);

/** The live checks of a project, with one text of it that is open and saved. */
async function begun(change: (shell: StandInLive) => void = () => {}, text = TEXT) {
  const shell = new StandInLive();
  change(shell);
  const live = new LiveChecks(shell);
  const heard: (Reading | null)[] = [];
  const follow = (file: string, project = ROOT) =>
    live.follow({ project, file, format: "markdown", heard: (one) => heard.push(one) });
  live.begin(ROOT);
  const main = follow(MAIN);
  main.now(text, text);
  await settle();
  return { shell, live, heard, follow, main };
}

test("a text is told as it is, and what is found in it is read with its place", async () => {
  const { shell, live, heard } = await begun();
  expect(live.state).toEqual({ kind: "on" });
  // Told first that the app makes the check of the whole paper.
  expect(shell.sent[0]).toMatchObject({
    method: "initialize",
    params: { initializationOptions: { wholeCheck: false } },
  });
  expect(shell.asked).toEqual(["start", "initialize", "initialized", "didOpen"]);
  expect(shell.sent[2]?.params.textDocument).toEqual({
    uri: URI,
    version: 1,
    languageId: "markdown",
    text: TEXT,
  });
  expect(heard).toHaveLength(1);
  expect(heard[0]?.text).toBe(TEXT);
  expect(heard[0]?.findings).toMatchObject([
    {
      ...{ gate: "G2", code: "unclassified-number", severity: "fail", route: null },
      message: "'120' is not bound to any source",
      hint: "bind it to a result",
      path: "C:\\papers\\論文\\manuscript\\main.md",
      place: { kind: "line", line: 3, first: 4, last: 6 },
    },
    { place: { first: 18, last: 19 } },
  ]);
});

test("what a text can use is asked with the file it is for, and answered as the engine says it", async () => {
  const { shell, live } = await begun();
  const says = { results: [], works: [], why: "an invented reason" };
  shell.usable = { says };
  const asked = live.usable(ROOT, MAIN);
  await settle();
  expect(await asked).toEqual({ said: says });
  expect(shell.askedUsable).toEqual([decodeURIComponent(URI)]);
  // Of another project than the one that is read, it knows nothing.
  expect(await live.usable("C:/papers/other", MAIN)).toBeNull();
  expect(shell.askedUsable).toHaveLength(1);
});

test("where the engine refuses that, its words are given, and the text is read on", async () => {
  const { shell, live, heard, main } = await begun();
  shell.usable = { refuses: "Traceback: it fell" };
  const asked = live.usable(ROOT, MAIN);
  await settle();
  expect(await asked).toEqual({ refused: "Traceback: it fell" });
  expect(live.state).toEqual({ kind: "on" });
  main.now(`${TEXT}99`, TEXT);
  await settle();
  expect(heard.at(-1)?.text).toBe(`${TEXT}99`);
});

test("where nothing answers, or the server ends first, nothing is given", async () => {
  const { shell, live } = await begun();
  shell.usable = null;
  const asked = live.usable(ROOT, MAIN);
  await settle();
  shell.event({ kind: "ended", status: 1, broken: null });
  await settle();
  expect(await asked).toBeNull();
  expect(await live.usable(ROOT, MAIN)).toBeNull();
  // Of one that takes no message, that is said as of any other message.
  live.start();
  await settle();
  shell.unsent = { code: "gone", quoted: null };
  const last = live.usable(ROOT, MAIN);
  await vi.advanceTimersByTimeAsync(END_AWAITED + 20);
  expect(await last).toBeNull();
  expect(live.state.kind).toBe("stopped");
});

const OFFERED = { isIncomplete: false, items: [] };

test("what can be put at the cursor is asked of the text as it is, by its line", async () => {
  const { shell, live, main } = await begun();
  shell.offers = { says: OFFERED };
  const typed = `${TEXT}\n😀 {{re`;
  main.now(typed, TEXT);
  const asked = live.offered({ project: ROOT, file: MAIN }, typed, typed.length);
  await settle();
  expect(await asked).toEqual(OFFERED);
  const line = typed.split("\n").length - 1;
  expect(shell.askedOffers).toEqual([{ text: typed, line, character: 7 }]);
});

test("it waits until the text is told, and is not asked of one that says something else by now", async () => {
  const { shell, live, main } = await begun();
  shell.offers = { says: OFFERED };
  shell.reads = false;
  // What is in the file is read first, so what is typed is held back.
  const saved = `${TEXT}Then 99.`;
  main.now(`${saved} {{`, saved);
  const first = live.offered({ project: ROOT, file: MAIN }, `${saved} {{`, saved.length + 3);
  await settle();
  expect(shell.askedOffers).toEqual([]);
  main.now(`${saved} {{r`, saved);
  const last = live.offered({ project: ROOT, file: MAIN }, `${saved} {{r`, saved.length + 4);
  shell.read(URI);
  await settle();
  expect(await first).toBeNull();
  expect(await last).toEqual(OFFERED);
  expect(shell.askedOffers.map(({ text }) => text)).toEqual([`${saved} {{r`]);
});

test("where there is none to ask, or it refuses, nothing can be put there", async () => {
  const { shell, live, main } = await begun();
  const here = { project: ROOT, file: MAIN };
  shell.offers = { refuses: "Traceback: it fell" };
  const refused = live.offered(here, TEXT, 0);
  await settle();
  expect(await refused).toBeNull();
  expect(live.state).toEqual({ kind: "on" });
  // Of a text that is not open, or is not this one, it is not asked.
  expect(await live.offered({ project: ROOT, file: MORE }, TEXT, 0)).toBeNull();
  expect(await live.offered(here, "another text", 0)).toBeNull();
  expect(shell.askedOffers).toHaveLength(1);
  main.end();
  expect(await live.offered(here, TEXT, 0)).toBeNull();
  live.leave();
  expect(await live.offered(here, TEXT, 0)).toBeNull();
  expect(shell.askedOffers).toHaveLength(1);
});

test("what is typed is told whole, and of what is typed meanwhile only the last", async () => {
  const { shell, heard, main } = await begun();
  let sent = () => {};
  const send = shell.send.bind(shell);
  shell.send = async (message) => {
    await new Promise<void>((done) => {
      sent = done;
    });
    await send(message);
  };
  for (const typed of ["1", "12", "123"]) main.now(`${TEXT}${typed}`, TEXT);
  sent();
  await settle();
  sent();
  await settle();
  expect(shell.told).toEqual([TEXT, `${TEXT}1`, `${TEXT}123`]);
  expect(shell.sent.at(-1)?.params.textDocument).toEqual({ uri: URI, version: 3 });
  expect(heard.at(-1)?.text).toBe(`${TEXT}123`);
});

test("what is said of a text that was changed since is left", async () => {
  const { shell, heard, main } = await begun();
  shell.reads = false;
  main.now(`${TEXT}99`, TEXT);
  await settle();
  shell.read(URI, undefined, 1);
  await settle();
  expect(heard).toHaveLength(1);
  shell.read(URI);
  await settle();
  expect(heard).toHaveLength(2);
});

test("what is typed after a save waits until the text that was saved is read", async () => {
  const { shell, heard, main } = await begun();
  shell.reads = false;
  const saved = `${TEXT}Then 99.`;
  main.now(saved, saved);
  main.saved();
  main.now(`${saved} And 77.`, saved);
  await settle();
  expect(shell.told.at(-1)).toBe(saved);
  shell.read(URI);
  await settle();
  expect(heard.at(-1)?.text).toBe(saved);
  expect(shell.told.at(-1)).toBe(`${saved} And 77.`);
  expect(shell.asked.slice(-3)).toEqual(["didChange", "didSave", "didChange"]);
});

test("nor is that text passed over where the person types on before the save has ended", async () => {
  const { shell, heard, main } = await begun();
  shell.reads = false;
  const saved = `${TEXT}Then 99.`;
  const more = `${saved} And 77.`;
  // Typed, about to be saved, and typed on.
  main.now(saved, TEXT);
  main.now(saved, saved);
  main.now(more, saved);
  main.saved();
  await settle();
  expect(shell.told.at(-1)).toBe(saved);
  shell.read(URI);
  await settle();
  expect(heard.at(-1)?.text).toBe(saved);
  expect(shell.told.at(-1)).toBe(more);
});

test("the text of the file is read first where the person typed before the live checks began", async () => {
  const shell = new StandInLive();
  const live = new LiveChecks(shell);
  const heard: (Reading | null)[] = [];
  const read = { format: "markdown", heard: (one: Reading | null) => heard.push(one) } as const;
  const main = live.follow({ project: ROOT, file: MAIN, ...read });
  const typed = `${TEXT}99`;
  main.now(typed, TEXT);
  live.begin(ROOT);
  await settle();
  expect(shell.told).toEqual([TEXT, typed]);
  expect(heard.map((one) => one?.text)).toEqual([TEXT, typed]);
  // Read once, it is not told again at each word.
  main.now(`${typed}9`, TEXT);
  await settle();
  expect(shell.told).toEqual([TEXT, typed, `${typed}9`]);
});

test("nor is it told again where it was read as it was typed, before it was in the file", async () => {
  const { shell, main } = await begun();
  const typed = `${TEXT}99`;
  main.now(typed, TEXT);
  await settle();
  main.now(typed, typed);
  main.now(`${typed} more`, typed);
  await settle();
  expect(shell.told).toEqual([TEXT, typed, `${typed} more`]);
});

test("the text of the file is read too where only that is another, as after a choice between two", async () => {
  const { shell, heard, main } = await begun();
  const typed = `${TEXT}99`;
  main.now(typed, TEXT);
  await settle();
  // The person takes what they typed, over what somebody else had saved.
  const theirs = `${TEXT}77`;
  main.now(typed, theirs);
  await settle();
  expect(shell.told.slice(-2)).toEqual([theirs, typed]);
  expect(heard.slice(-2).map((one) => one?.text)).toEqual([theirs, typed]);
});

test("where the project changes while text is not saved, the text of its file is read anew too", async () => {
  const { shell, live, heard, main } = await begun();
  const typed = `${TEXT}99`;
  main.now(typed, TEXT);
  await settle();
  live.changed();
  await settle();
  expect(shell.told).toEqual([TEXT, typed, TEXT, typed]);
  expect(heard.slice(-2).map((one) => one?.text)).toEqual([TEXT, typed]);
});

test("nor is it passed over where the project changes again just after it was read", async () => {
  const shell = new StandInLive();
  const live = new LiveChecks(shell);
  const heard: string[] = [];
  let changes = 1;
  const main = live.follow({
    ...{ project: ROOT, file: MAIN, format: "markdown" },
    heard: (one) => {
      heard.push(one?.text ?? "");
      if (one?.text === TEXT && changes > 0) {
        changes -= 1;
        live.changed();
      }
    },
  });
  main.now(`${TEXT}99`, TEXT);
  live.begin(ROOT);
  await settle();
  // Read before that change, after it, and only then what is typed.
  expect(heard).toEqual([TEXT, TEXT, `${TEXT}99`]);
});

test("one that says nothing of it holds up what is typed for a moment only", async () => {
  const { shell, main } = await begun((one) => {
    one.reads = false;
  });
  main.now(`${TEXT}99`, TEXT);
  await vi.advanceTimersByTimeAsync(READ_WITHIN - 100);
  expect(shell.told).toEqual([TEXT]);
  await vi.advanceTimersByTimeAsync(200);
  expect(shell.told).toEqual([TEXT, `${TEXT}99`]);
  // It is not known what is in the file yet, so that is asked again with what is typed next.
  shell.reads = true;
  main.now(`${TEXT}999`, TEXT);
  await settle();
  expect(shell.told.slice(2)).toEqual([TEXT, `${TEXT}999`]);
});

test("a save of a text that did not change is told too", async () => {
  const { shell, main } = await begun();
  main.now(TEXT, TEXT);
  main.saved();
  await settle();
  expect(shell.asked.slice(-2)).toEqual(["didOpen", "didSave"]);
});

test("a change of the project's files is told, and the text is read again", async () => {
  const { shell, live, heard } = await begun();
  live.changed();
  await settle();
  const uri = URI.replace("manuscript/main.md", "paper.yaml");
  expect(shell.sent.at(-1)?.params).toEqual({ changes: [{ uri, type: 2 }] });
  expect(heard).toHaveLength(2);
});

test("a text that is no longer open is closed there, and no other project's is told", async () => {
  const { shell, follow, main } = await begun();
  const more = follow(MORE);
  more.now("# More\n", "# More\n");
  follow(MAIN, "C:\\other").now("Of 77.", "Of 77.");
  await settle();
  expect(shell.told).toEqual([TEXT, "# More\n"]);
  main.end();
  main.now(TEXT, TEXT);
  await settle();
  expect(shell.asked.at(-1)).toBe("didOpen");
  more.end();
  await settle();
  expect(shell.asked.at(-1)).toBe("didClose");
});

test("it ends with the project, and begins with the next one", async () => {
  const { shell, live, heard, follow } = await begun();
  live.begin(ROOT.toUpperCase());
  await settle();
  expect(shell.asked).not.toContain("stop");
  live.leave();
  live.leave();
  await settle();
  expect(live.state).toEqual({ kind: "off" });
  expect(heard.at(-1)).toBeNull();
  expect(shell.asked.slice(4)).toEqual(["stop"]);
  live.changed();
  live.begin("C:\\other");
  follow(MAIN, "C:\\other").now("Of 77.", "Of 77.");
  await settle();
  expect(shell.asked.slice(5)).toEqual(["start", "initialize", "initialized", "didOpen"]);
  expect(shell.told.at(-1)).toBe("Of 77.");
});

test("the shell is asked for one thing after the other, and a start that is of no more use is not made", async () => {
  const shell = new StandInLive();
  let started = () => {};
  shell.starting = new Promise<void>((done) => {
    started = done;
  });
  const live = new LiveChecks(shell);
  live.begin(ROOT);
  live.leave();
  live.begin(ROOT);
  live.leave();
  live.begin("C:\\other");
  await settle();
  // The first had been asked for already, or was not yet: it is stopped before the next in any case.
  started();
  await settle();
  const asked = shell.asked.filter((one) => one === "start" || one === "stop");
  expect(asked.at(-1)).toBe("start");
  expect(asked.filter((one) => one === "start")).toHaveLength(1);
  expect(live.state).toEqual({ kind: "on" });
});

test("one that stops says why, and is started again with the texts that are open", async () => {
  const { shell, live, heard, main } = await begun();
  shell.event({ kind: "log", line: "MemoryError" });
  shell.event({ kind: "ended", status: 3, broken: null });
  await settle();
  expect(live.state).toEqual({ kind: "stopped", reason: { status: 3 }, log: ["MemoryError"] });
  expect(heard.at(-1)).toBeNull();
  // What it left running is ended.
  expect(shell.asked.at(-1)).toBe("stop");
  // The text can still be typed, and the page comes back without starting it.
  main.now(`${TEXT}99`, TEXT);
  live.begin(ROOT);
  await settle();
  expect(live.state.kind).toBe("stopped");
  live.start();
  expect(live.state).toEqual({ kind: "starting" });
  await settle();
  expect(live.state).toEqual({ kind: "on" });
  expect(shell.told.slice(-2)).toEqual([TEXT, `${TEXT}99`]);
  expect(heard.at(-1)?.text).toBe(`${TEXT}99`);
  expect(shell.asked.filter((one) => one === "stop")).toHaveLength(1);
});

test("one that cannot be started, or answers what is no answer, is said", async () => {
  const fault = { code: "not-started", quoted: "python.exe: not found" };
  const { live } = await begun((shell) => {
    shell.failure = fault;
  });
  expect(live.state).toMatchObject({ kind: "stopped", reason: { fault } });
  const other = await begun((shell) => {
    shell.greets = false;
  });
  expect(other.live.state).toEqual({ kind: "starting" });
  other.shell.says({ jsonrpc: "2.0", id: 0, error: { code: -32603, message: "it failed" } });
  await settle();
  expect(other.live.state).toMatchObject({ kind: "stopped", reason: { said: "it failed" } });
});

test("a finding that cannot be read stops it, and is not left out unsaid", async () => {
  for (const found of [[{ message: "odd" }], "none"]) {
    const { shell, live, heard } = await begun();
    shell.read(URI, found);
    await settle();
    expect(live.state).toMatchObject({ kind: "stopped", reason: { part: "diagnostics" } });
    expect(heard).toEqual([expect.anything(), null]);
  }
});

test("one that takes no message is waited for, and then said to have gone", async () => {
  const { shell, live, main } = await begun();
  shell.unsent = { code: "gone", quoted: null };
  main.now(`${TEXT}99`, TEXT);
  await vi.advanceTimersByTimeAsync(END_AWAITED - 100);
  expect(live.state).toEqual({ kind: "on" });
  await vi.advanceTimersByTimeAsync(200);
  expect(live.state).toMatchObject({ reason: { fault: { code: "gone" } } });
  // Where the shell says how it ended, that is what is said.
  const other = await begun();
  other.shell.unsent = { code: "gone", quoted: null };
  other.main.now(`${TEXT}99`, TEXT);
  other.shell.event({ kind: "ended", status: 7, broken: null });
  await vi.advanceTimersByTimeAsync(END_AWAITED + 100);
  expect(other.live.state).toMatchObject({ reason: { status: 7 } });
});

test("its state is told to who asks for it, until they no longer do", async () => {
  const { live } = await begun();
  const told = vi.fn();
  const leave = live.subscribe(told);
  live.leave();
  expect(told).toHaveBeenCalledTimes(1);
  leave();
  live.begin(ROOT);
  expect(told).toHaveBeenCalledTimes(1);
});
