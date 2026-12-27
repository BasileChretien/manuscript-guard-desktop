import "vscode-jsonrpc/node";
import { afterEach, expect, test, vi } from "vitest";
import { END_AWAITED, LOG_KEPT } from "../../src/engine/heard.ts";
import { Session, type SessionState, SLOW } from "../../src/engine/session.ts";
import { DOCUMENT, StandInShell } from "../support/shell.ts";

const ENDED = { kind: "ended", status: 3, broken: null } as const;

/** A session whose shell has been asked to start the engine. */
async function begun(change: (shell: StandInShell) => void = () => {}) {
  const shell = new StandInShell();
  change(shell);
  const session = new Session(shell);
  session.start();
  await vi.waitFor(() => shell.latest);
  return { shell, session };
}

/** As `begun`, with an engine that does not answer. */
const silent = () =>
  begun((shell) => {
    shell.document = undefined;
  });

function reaches(session: Session, kind: SessionState["kind"]) {
  return vi.waitFor(() => {
    expect(session.state.kind).toBe(kind);
    return session.state;
  });
}

afterEach(() => {
  vi.useRealTimers();
});

test("it is starting until the engine says what it can do, then ready", async () => {
  const session = new Session(new StandInShell());
  session.start();
  expect(session.state).toEqual({ kind: "starting" });
  expect(await reaches(session, "ready")).toMatchObject({ capabilities: { engine: "9.9.9" } });
});

test("a document number the app does not know is refused, and its engine is stopped", async () => {
  const { shell, session } = await begun((shell) => {
    shell.document = { ...DOCUMENT, version: 2 };
  });
  const refused = { kind: "refused", engine: "9.9.9", version: 2 };
  expect(await reaches(session, "refused")).toEqual(refused);
  await vi.waitFor(() => expect(shell.asked).toEqual(["start", "stop"]));
  shell.latest.say(ENDED);
  expect(session.state).toEqual(refused);
});

test("a document of the known number and another shape stops the engine", async () => {
  const { shell, session } = await begun((shell) => {
    shell.document = { ...DOCUMENT, commands: "none" };
  });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "answer",
    reason: { part: "commands" },
  });
  await vi.waitFor(() => expect(shell.asked).toEqual(["start", "stop"]));
});

test("an engine that cannot be started is said, with the shell's reason", async () => {
  const fault = { code: "not-started", quoted: "python.exe: not found" };
  const { session } = await begun((shell) => {
    shell.failure = fault;
  });
  expect(await reaches(session, "stopped")).toMatchObject({ why: "start", reason: { fault } });
});

test("a failure the app has no words for is said as it came", async () => {
  const { session } = await begun((shell) => {
    shell.failure = "Command engine_start not allowed";
  });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "start",
    reason: { fault: { code: "unknown", quoted: "Command engine_start not allowed" } },
  });
});

test("an engine that ends before it answers is said, with its log", async () => {
  const { shell, session } = await silent();
  await vi.waitFor(() => expect(shell.latest.sent).toHaveLength(1));
  shell.latest.say({ kind: "log", line: "ModuleNotFoundError: pygls" });
  shell.latest.say(ENDED);
  expect(await reaches(session, "stopped")).toEqual({
    kind: "stopped",
    why: "ended",
    reason: { status: 3 },
    log: ["ModuleNotFoundError: pygls"],
  });
});

test("an engine that ends once it was ready is said too", async () => {
  const { shell, session } = await begun();
  await reaches(session, "ready");
  const broken = { code: "not-a-header", quoted: "Hello from a library" } as const;
  shell.latest.say({ kind: "ended", status: null, broken });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "broken",
    reason: { fault: broken },
  });
});

test("started again, it is ready again, and the old engine is not listened to", async () => {
  const { shell, session } = await begun();
  await reaches(session, "ready");
  const old = shell.latest;
  old.say(ENDED);
  await reaches(session, "stopped");
  session.start();
  expect(session.state).toEqual({ kind: "starting" });
  old.say(ENDED);
  await reaches(session, "ready");
  old.say(ENDED);
  expect(session.state.kind).toBe("ready");
  expect(shell.asked).toEqual(["start", "stop", "start"]);
});

test("two starts made together are one", async () => {
  const shell = new StandInShell();
  const session = new Session(shell);
  session.start();
  session.start();
  await reaches(session, "ready");
  expect(shell.starts).toHaveLength(1);
});

test("a start waits until the engine before it has been stopped", async () => {
  let stopped = () => {};
  const { shell, session } = await begun((shell) => {
    shell.stopping = new Promise((done) => {
      stopped = done;
    });
  });
  await reaches(session, "ready");
  shell.latest.say(ENDED);
  session.start();
  await new Promise((soon) => setTimeout(soon, 50));
  expect(shell.asked).toEqual(["start", "stop"]);
  stopped();
  await reaches(session, "ready");
  expect(shell.asked).toEqual(["start", "stop", "start"]);
});

test("only the last lines of the log are kept", async () => {
  const { shell, session } = await begun();
  await reaches(session, "ready");
  for (let line = 0; line < LOG_KEPT + 5; line++) {
    shell.latest.say({ kind: "log", line: String(line) });
  }
  shell.latest.say(ENDED);
  const state = await reaches(session, "stopped");
  expect(state.kind === "stopped" && state.log).toHaveLength(LOG_KEPT);
  expect(state.kind === "stopped" && state.log[0]).toBe("5");
});

test("each change is told to those who asked, until they stop", async () => {
  const session = new Session(new StandInShell());
  const told = vi.fn();
  const stop = session.subscribe(told);
  session.start();
  await reaches(session, "ready");
  expect(told).toHaveBeenCalledTimes(2);
  stop();
  session.start();
  await reaches(session, "ready");
  expect(told).toHaveBeenCalledTimes(2);
});

test("text that is no message is said, and its engine is stopped", async () => {
  const { shell, session } = await silent();
  shell.latest.say({ kind: "message", text: `Traceback ${"x".repeat(500)}` });
  const state = await reaches(session, "stopped");
  expect(state).toMatchObject({ why: "broken", reason: { fault: { code: "not-json" } } });
  expect(JSON.stringify(state)).toContain("Traceback");
  expect(JSON.stringify(state).length).toBeLessThan(300);
  await vi.waitFor(() => expect(shell.asked).toEqual(["start", "stop"]));
});

test("a message that cannot be sent waits for the engine's end, which has the log", async () => {
  const { shell, session } = await begun((shell) => {
    shell.unsent = { code: "gone", quoted: null };
  });
  await vi.waitFor(() => expect(shell.latest.sent).toHaveLength(1));
  await new Promise((soon) => setTimeout(soon, 50));
  expect(session.state.kind).toBe("starting");
  shell.latest.say({ kind: "log", line: "No module named manuscript_guard" });
  shell.latest.say(ENDED);
  expect(session.state).toMatchObject({
    why: "ended",
    reason: { status: 3 },
    log: ["No module named manuscript_guard"],
  });
});

test("where no end is said after that, the shell's own reason is", async () => {
  vi.useFakeTimers();
  const fault = { code: "gone", quoted: null };
  const { session } = await begun((shell) => {
    shell.unsent = fault;
  });
  await vi.advanceTimersByTimeAsync(END_AWAITED);
  expect(session.state).toMatchObject({ why: "ended", reason: { fault } });
});

test("an engine that takes long to answer is said to be slow, with its log, and can still be ready", async () => {
  vi.useFakeTimers();
  const { shell, session } = await silent();
  shell.latest.say({ kind: "log", line: "loading" });
  await vi.advanceTimersByTimeAsync(SLOW - 10_000);
  expect(session.state.kind).toBe("starting");
  await vi.advanceTimersByTimeAsync(10_000);
  expect(session.state).toEqual({ kind: "slow", log: ["loading"] });
  shell.latest.say({ kind: "log", line: "waiting for the disk" });
  expect(session.state).toEqual({ kind: "slow", log: ["loading", "waiting for the disk"] });
  const { id } = JSON.parse(shell.latest.sent[0] ?? "");
  const text = JSON.stringify({ jsonrpc: "2.0", id, result: DOCUMENT });
  shell.latest.say({ kind: "message", text });
  await vi.advanceTimersByTimeAsync(10);
  expect(session.state.kind).toBe("ready");
});

test("an engine that is ready in time is not said to be slow later", async () => {
  vi.useFakeTimers();
  const { session } = await begun();
  await vi.advanceTimersByTimeAsync(SLOW * 2);
  expect(session.state.kind).toBe("ready");
});

test("a command runs on an engine that is ready, and on no other", async () => {
  const job = { command: "check", values: {}, folder: "C:/papers" };
  const { shell, session } = await silent();
  expect(await session.run(job, () => {}).ended).toEqual({ kind: "lost" });
  expect(shell.latest.sent.filter((one) => one.includes('"run"'))).toEqual([]);
  const other = await begun();
  await reaches(other.session, "ready");
  other.session.run(job, () => {});
  expect(other.shell.latest.sent.map((one) => JSON.parse(one).method)).toContain("run");
});

test("the line of a job comes from the engine that is ready, and from no other", async () => {
  const job = { command: "check", values: {}, folder: "C:/papers/one" };
  const shell = new StandInShell();
  const session = new Session(shell);
  expect(await session.line(job)).toBeNull();
  session.start();
  await reaches(session, "ready");
  expect(await session.line(job)).toEqual({ line: ["check"] });
  shell.latest.say(ENDED);
  expect(await session.line(job)).toBeNull();
});
