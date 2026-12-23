import "vscode-jsonrpc/node";
import { expect, test, vi } from "vitest";
import { END_AWAITED, LOG_KEPT, Session, type SessionState } from "../../src/engine/session.ts";
import { DOCUMENT, StandInShell } from "../support/shell.ts";

const ENDED = { kind: "ended", status: 3, broken: null } as const;

function begun(change: (shell: StandInShell) => void = () => {}) {
  const shell = new StandInShell();
  change(shell);
  const session = new Session(shell);
  session.start();
  return { shell, session };
}

function reaches(session: Session, kind: SessionState["kind"]) {
  return vi.waitFor(() => {
    expect(session.state.kind).toBe(kind);
    return session.state;
  });
}

test("it is starting until the engine says what it can do, then ready", async () => {
  const { session } = begun();
  expect(session.state).toEqual({ kind: "starting" });
  expect(await reaches(session, "ready")).toMatchObject({ capabilities: { engine: "9.9.9" } });
});

test("a document number the app does not know is refused, with nothing of the document kept", async () => {
  const { session } = begun((shell) => {
    shell.document = { ...DOCUMENT, version: 2 };
  });
  expect(await reaches(session, "refused")).toEqual({
    kind: "refused",
    engine: "9.9.9",
    version: 2,
  });
});

test("a document of the known number and another shape stops the session", async () => {
  const { session } = begun((shell) => {
    shell.document = { ...DOCUMENT, commands: "none" };
  });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "answer",
    reason: { part: "commands" },
  });
});

test("an engine that cannot be started is said, with the reason", async () => {
  const { session } = begun((shell) => {
    shell.failure = "python.exe could not be started";
  });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "start",
    reason: { said: "python.exe could not be started" },
  });
});

test("an engine that ends before it answers is said, with its log", async () => {
  const { shell, session } = begun((shell) => {
    shell.document = undefined;
  });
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
  const { shell, session } = begun();
  await reaches(session, "ready");
  shell.latest.say({ kind: "ended", status: 1, broken: "a line that is no header" });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "broken",
    reason: { said: "a line that is no header" },
  });
});

test("started again, it is ready again, and the old engine is not listened to", async () => {
  const { shell, session } = begun();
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
  expect(shell.starts).toHaveLength(2);
});

test("only the last lines of the log are kept", async () => {
  const { shell, session } = begun();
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
  const { shell, session } = begun();
  const told = vi.fn();
  const stop = session.subscribe(told);
  await reaches(session, "ready");
  expect(told).toHaveBeenCalledTimes(1);
  stop();
  shell.latest.say(ENDED);
  expect(told).toHaveBeenCalledTimes(1);
});

test("text that is no message is said, and does not leave the app waiting", async () => {
  const { shell, session } = begun((shell) => {
    shell.document = undefined;
  });
  shell.latest.say({ kind: "message", text: "Traceback (most recent call last)" });
  expect(await reaches(session, "stopped")).toMatchObject({
    why: "broken",
    reason: { said: expect.stringContaining("Traceback") },
  });
});

test("a message that cannot be sent waits for the engine's end, which has the log", async () => {
  const { shell, session } = begun((shell) => {
    shell.unsent = "the engine has ended";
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
  try {
    const { session } = begun((shell) => {
      shell.unsent = "the engine is not running";
    });
    await vi.advanceTimersByTimeAsync(END_AWAITED);
    expect(session.state).toMatchObject({
      why: "ended",
      reason: { said: "the engine is not running" },
    });
  } finally {
    vi.useRealTimers();
  }
});
