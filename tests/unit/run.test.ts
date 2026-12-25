import "vscode-jsonrpc/node";
import { expect, test } from "vitest";
import { connect, type JobEvent } from "../../src/engine/client.ts";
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
  return { client, sent, says };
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

test("stopped, the engine is told which job, and the job ends when the engine says so", async () => {
  const { client, sent, says } = await connected();
  const job = client.run(JOB, () => {});
  job.stop();
  job.stop();
  const { id } = sent()[0];
  expect(sent().slice(1)).toMatchObject([{ method: "$/cancelRequest", params: { id } }]);
  says({ id, error: { code: -32800, message: "cancelled" } });
  expect(await job.ended).toEqual({ kind: "stopped" });
});

test.each([
  [
    "another job runs in the folder",
    { code: -32001, message: "busy", data: { id: 4, command: "build", folder: "C:/papers/one" } },
    { kind: "busy", command: "build" },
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
