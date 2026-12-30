import "vscode-jsonrpc/node";
import { expect, test, vi } from "vitest";
import { connect, type JobEvent, waitsAfter } from "../../src/engine/client.ts";
import { type EngineEvent, ShellReader, ShellWriter } from "../../src/engine/shell.ts";
import { StandInShell } from "../support/shell.ts";

const JOB = { command: "check", values: { json: true }, folder: "C:/papers/one" };

/** A client of an engine that says only what the test makes it say. */
async function connected() {
  const shell = new StandInShell();
  shell.line = () => undefined;
  const reader = new ShellReader();
  await shell.start((event: EngineEvent) => {
    if (event.kind === "message") reader.take(event.text);
  });
  const client = connect(reader, new ShellWriter(shell));
  const sent = () => shell.latest.sent.map((one) => JSON.parse(one));
  const says = (message: object) =>
    shell.latest.say({ kind: "message", text: JSON.stringify({ jsonrpc: "2.0", ...message }) });
  return { client, shell, sent, says };
}

test("a job is asked for with its values and folder, and its end is told", async () => {
  const { client, sent, says } = await connected();
  const job = client.run(JOB, () => {});
  expect(sent()).toMatchObject([{ method: "run", params: JOB }]);
  says({ id: sent()[0].id, result: { exit: 1, line: ["check", "--json"], json: { a: 1 } } });
  expect(await job.ended).toEqual({
    kind: "done",
    exit: 1,
    line: ["check", "--json"],
    json: { a: 1 },
  });
});

test("what a job prints and its steps go to it, and those of another job do not", async () => {
  const { client, sent, says } = await connected();
  const first: JobEvent[] = [];
  const second: JobEvent[] = [];
  const one = client.run(JOB, (event) => first.push(event));
  const two = client.run({ ...JOB, folder: "C:/papers/two" }, (event) => second.push(event));
  await vi.waitFor(() => expect(sent()).toHaveLength(2));
  const [a, b] = sent().map((message) => message.id);
  says({ method: "job/output", params: { id: b, stream: "stderr", text: "two\n" } });
  says({ method: "job/output", params: { id: a, stream: "stdout", text: "論文\n" } });
  says({ method: "job/step", params: { id: a, step: "lookup", done: 2, total: 9 } });
  says({ id: a, result: { exit: 0, line: [], json: null } });
  says({ id: b, result: { exit: 0, line: [], json: null } });
  await Promise.all([one.ended, two.ended]);
  expect(first).toEqual([
    { kind: "output", stream: "stdout", text: "論文\n" },
    { kind: "step", step: "lookup", done: 2, total: 9 },
  ]);
  expect(second).toEqual([{ kind: "output", stream: "stderr", text: "two\n" }]);
});

test.each([
  ["while it waits", [], true],
  ["once it has begun", ["job/begun"], undefined],
])("a job that is stopped %s says whether anything ran", async (_, then, isUnbegun) => {
  const { client, sent, says } = await connected();
  const job = client.run(JOB, () => {});
  const { id } = sent()[0];
  says({ method: "job/waiting", params: { id, command: "bind" } });
  for (const method of then) says({ method, params: { id } });
  job.stop();
  says({ id, error: { code: -32800, message: "cancelled" } });
  expect(await job.ended).toEqual({ kind: "stopped", ...(isUnbegun && { isUnbegun }) });
});

test("a job that waits for an agent's tool says so, for which command, and that it has begun", async () => {
  const { client, sent, says } = await connected();
  const heard: JobEvent[] = [];
  const job = client.run(JOB, (event) => heard.push(event));
  const { id } = sent()[0];
  says({ method: "job/waiting", params: { id, command: "bind" } });
  says({ method: "job/begun", params: { id } });
  says({ method: "job/waiting", params: { id: 99, command: "of another job" } });
  says({ id, result: { exit: 0, line: [], json: null } });
  await job.ended;
  expect(heard).toEqual([{ kind: "waiting", command: "bind" }, { kind: "begun" }]);
  expect(heard.map(waitsAfter)).toEqual(["bind", null]);
});

test("stopped, the engine is told which job, and the job ends when the engine says so", async () => {
  const { client, sent, says } = await connected();
  const job = client.run(JOB, () => {});
  job.stop();
  job.stop();
  const { id } = sent()[0];
  await vi.waitFor(() =>
    expect(sent().slice(1)).toMatchObject([{ method: "$/cancelRequest", params: { id } }]),
  );
  says({ id, error: { code: -32800, message: "cancelled" } });
  expect(await job.ended).toEqual({ kind: "stopped" });
});

test.each([
  [
    "another job runs in the paper",
    { code: -32001, message: "busy", data: { id: 4, command: "build", folder: "C:/papers/one" } },
    { kind: "busy", command: "build", isElsewhere: false },
  ],
  [
    "one of another window runs in the paper",
    { code: -32001, message: "busy", data: { id: null, command: "build", folder: "C:/papers" } },
    { kind: "busy", command: "build", isElsewhere: true },
  ],
  [
    "it ran past its limit",
    { code: -32002, message: "over", data: { line: [] } },
    { kind: "late" },
  ],
  [
    "the engine refuses its values",
    { code: -32602, message: "limit: 'x' is not of type 'integer'" },
    { kind: "refused", said: "limit: 'x' is not of type 'integer'" },
  ],
  [
    "something in the engine failed",
    { code: -32603, message: "PermissionError: results.json" },
    { kind: "refused", said: "PermissionError: results.json" },
  ],
])("a job that does not run because %s is told so", async (_, error, outcome) => {
  const { client, sent, says } = await connected();
  const job = client.run(JOB, () => {});
  says({ id: sent()[0].id, error });
  expect(await job.ended).toEqual(outcome);
});

test("a job whose engine stops is lost, and not left waiting", async () => {
  const { client } = await connected();
  const job = client.run(JOB, () => {});
  client.dispose();
  expect(await job.ended).toEqual({ kind: "lost" });
});

const KEYS = [{ variable: "MISTRAL_API_KEY", address: "https://api.mistral.ai/v1" }];

test("a run that needs keys goes where the shell adds them, and no other message does", async () => {
  const { client, shell, sent, says } = await connected();
  const job = client.run({ ...JOB, keys: KEYS }, () => {});
  client.run({ ...JOB, folder: "C:/papers/two" }, () => {});
  await vi.waitFor(() => expect(sent()).toHaveLength(2));
  expect(shell.keyed.map((one) => JSON.parse(one).params.keys)).toEqual([KEYS]);
  says({ id: sent()[0].id, result: { exit: 0, line: [], json: null } });
  expect(await job.ended).toMatchObject({ kind: "done" });
});

test("a run the shell has no key for says so, and is not said to be lost", async () => {
  const { client, shell, sent } = await connected();
  shell.keyless = { code: "no-key", quoted: "MISTRAL_API_KEY" };
  const job = client.run({ ...JOB, keys: KEYS }, () => {});
  expect(await job.ended).toEqual({ kind: "unsent", fault: shell.keyless });
  expect(sent()).toEqual([]);
  shell.keyless = { code: "gone", quoted: null };
  expect(await client.run({ ...JOB, keys: KEYS }, () => {}).ended).toEqual({ kind: "lost" });
});

test("a job stopped at once is stopped after it was sent, not before", async () => {
  const { client, shell } = await connected();
  const order: string[] = [];
  const { promise, resolve } = Promise.withResolvers<void>();
  // The shell looks for the key first, which takes it a moment.
  shell.sendWithKeys = () => promise.then(() => void order.push("run"));
  shell.send = async (message) => void order.push(JSON.parse(message).method);
  client.run({ ...JOB, keys: KEYS }, () => {}).stop();
  await new Promise((done) => setTimeout(done, 20));
  expect(order).toEqual([]);
  resolve();
  await vi.waitFor(() => expect(order).toEqual(["run", "$/cancelRequest"]));
});

test("a message the shell refused does not hold back the next", async () => {
  const { client, shell, sent } = await connected();
  const failing = { code: "gone", quoted: null };
  shell.keyless = failing;
  const lost = client.run({ ...JOB, keys: KEYS }, () => {});
  client.run(JOB, () => {});
  expect(await lost.ended).toEqual({ kind: "lost" });
  await vi.waitFor(() => expect(sent()).toHaveLength(1));
});

test("the command line of a job is asked for, and nothing is run", async () => {
  const { client, sent, says } = await connected();
  const { command, values } = JOB;
  const line = client.line({ command, values });
  expect(sent()).toMatchObject([{ method: "line", params: { command, values } }]);
  says({ id: sent()[0].id, result: { line: ["check", "--json"] } });
  expect(await line).toEqual({ line: ["check", "--json"] });
});

test("a line the engine refuses to write comes with its reason", async () => {
  const { client, sent, says } = await connected();
  const line = client.line(JOB);
  says({ id: sent()[0].id, error: { code: -32602, message: "no such folder: 論文" } });
  expect(await line).toEqual({ said: "no such folder: 論文" });
});

test("a job is heard by its own number, also where a line was asked for beside it", async () => {
  const { client, sent, says } = await connected();
  const heard: JobEvent[] = [];
  const job = client.run(JOB, (event) => heard.push(event));
  void client.line(JOB);
  const [run] = sent().map((message) => message.id);
  says({ method: "job/output", params: { id: run, stream: "stdout", text: "one\n" } });
  says({ id: run, result: { exit: 0, line: [], json: null } });
  await job.ended;
  expect(heard).toEqual([{ kind: "output", stream: "stdout", text: "one\n" }]);
});
