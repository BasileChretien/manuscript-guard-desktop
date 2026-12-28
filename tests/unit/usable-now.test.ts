import "vscode-jsonrpc/node";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { LiveChecks } from "../../src/engine/live.ts";
import { UNANSWERED, UsableNow } from "../../src/write/usable-now.ts";
import { StandInLive } from "../support/live.ts";
import { USABLE } from "../support/usable.ts";
import { MAIN, MORE, ROOT } from "../support/writing.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
/** Has all happen that waits for nothing. */
const settled = () => vi.advanceTimersByTimeAsync(200);
/** The same paper, with another mean. */
const after = (shown: string) => ({
  ...USABLE,
  results: USABLE.results.map((one) => (one.name === "results.age.mean" ? { ...one, shown } : one)),
});

async function begun({ opens = true } = {}) {
  const server = new StandInLive();
  server.usable = { says: USABLE };
  const live = new LiveChecks(server);
  const now = new UsableNow(live, ROOT);
  const told = vi.fn();
  now.subscribe(told);
  if (opens) now.opened(MAIN);
  live.begin(ROOT);
  await settled();
  const mean = () => now.state.usable?.results.get("results.age.mean")?.shown;
  return { server, live, now, told, mean };
}

test("it is asked once the live checks are on, of a file that is open", async () => {
  const { server, now, mean } = await begun({ opens: false });
  expect(server.askedUsable).toEqual([]);
  now.opened(MAIN);
  await settled();
  expect(mean()).toBe("63.4");
  now.opened(MORE);
  await settled();
  expect(server.askedUsable).toHaveLength(1);
  expect(server.askedUsable[0]).toMatch(/main\.md$/);
});

test("a file that is open before they are on is asked for then", async () => {
  const { server, mean } = await begun();
  expect(mean()).toBe("63.4");
  expect(server.askedUsable).toHaveLength(1);
});

test("what was listed stands until the next answer, and changes made meanwhile are asked for once", async () => {
  const { server, now, told, mean } = await begun();
  const means: unknown[] = [];
  told.mockImplementation(() => means.push(mean()));
  server.usable = null;
  void now.ask();
  await settled();
  void now.ask();
  void now.ask();
  await settled();
  expect(mean()).toBe("63.4");
  expect(server.askedUsable).toHaveLength(2);
  // What is answered now was read before the last change.
  server.usable = { says: after("64.0") };
  const { id } = server.sent.at(-1) ?? {};
  server.answers(id, after("1.0"));
  await settled();
  // The answer that was overtaken is never shown.
  expect(means).toEqual(["64.0"]);
  expect(server.askedUsable).toHaveLength(3);
});

test("a number does not stand for long where nothing answers, however often it is asked", async () => {
  const { server, now, mean } = await begun();
  server.usable = null;
  void now.ask();
  await vi.advanceTimersByTimeAsync(UNANSWERED / 2);
  void now.ask();
  // One that is overtaken is no answer.
  server.answers(server.sent.at(-1)?.id, after("1.0"));
  await vi.advanceTimersByTimeAsync(UNANSWERED / 2 - 1);
  expect(mean()).toBe("63.4");
  await vi.advanceTimersByTimeAsync(1);
  expect(now.state).toEqual({ usable: null, why: null, late: true });
  // It is not given up: what it says at last is shown.
  server.answers(server.sent.at(-1)?.id, after("64.0"));
  await settled();
  expect(mean()).toBe("64.0");
  expect(now.state.late).toBe(false);
});

test("while files go on changing it is asked again only once it has answered", async () => {
  const { server, now, mean } = await begun();
  server.usable = null;
  now.askOn();
  now.askOn();
  await settled();
  expect(server.askedUsable).toHaveLength(2);
  server.answers(server.sent.at(-1)?.id, after("64.0"));
  await settled();
  expect(mean()).toBe("64.0");
  expect(server.askedUsable).toHaveLength(2);
  now.askOn();
  await settled();
  expect(server.askedUsable).toHaveLength(3);
});

test("a file that is half written while files change takes no number away, until it is so twice", async () => {
  const { server, now, mean } = await begun();
  const refusal = { refuses: "results/main.json: line 1 cannot be read" };
  const asksOn = async (answer: typeof server.usable) => {
    server.usable = answer;
    now.askOn();
    await settled();
  };
  await asksOn(refusal);
  expect(mean()).toBe("63.4");
  await asksOn({ says: after("64.0") });
  expect(mean()).toBe("64.0");
  await asksOn(refusal);
  expect(mean()).toBe("64.0");
  await asksOn(refusal);
  expect(now.state).toMatchObject({ usable: null, why: { said: refusal.refuses } });
  // Once the files are still, the first time counts.
  await asksOn({ says: after("65.0") });
  await Promise.all([now.ask(), settled()]);
  server.usable = null;
  now.askOn();
  await settled();
  void now.ask();
  server.usable = refusal;
  server.answers(server.sent.at(-1)?.id, after("66.0"));
  await settled();
  expect(now.state).toMatchObject({ usable: null, why: { said: refusal.refuses } });
});

test("where they stop by themselves it stands, until a file changes", async () => {
  const { server, live, now, mean } = await begun();
  server.event({ kind: "ended", status: 1, broken: null });
  await settled();
  expect(live.state.kind).toBe("stopped");
  expect(mean()).toBe("63.4");
  void now.ask();
  await settled();
  expect(now.state).toEqual({ usable: null, why: null, late: false });
  server.usable = { says: after("64.0") };
  live.start();
  await settled();
  expect(mean()).toBe("64.0");
});

test("it goes with the project, and is asked again when that is back", async () => {
  const { server, live, now, mean } = await begun();
  live.leave();
  expect(now.state.usable).toBeNull();
  live.begin("C:\\papers\\other");
  await settled();
  expect(now.state.usable).toBeNull();
  expect(server.askedUsable).toHaveLength(1);
  live.leave();
  live.begin(ROOT);
  await settled();
  expect(mean()).toBe("63.4");
});

test("why the engine lists nothing is kept, in its words", async () => {
  const { server, now, told } = await begun();
  const nothing = { results: [], works: [] };
  for (const usable of [
    { refuses: "paper.yaml: no such stage" },
    { says: { ...nothing, why: "paper.yaml: no such stage" } },
  ]) {
    server.usable = usable;
    await Promise.all([now.ask(), settled()]);
    expect(now.state).toEqual({
      usable: null,
      why: { kind: "refused", said: "paper.yaml: no such stage" },
      late: false,
    });
  }
  server.usable = { says: "nothing the app can read" };
  await Promise.all([now.ask(), settled()]);
  expect(now.state).toEqual({ usable: null, why: { kind: "unread" }, late: false });
  expect(told).toHaveBeenCalled();
});
