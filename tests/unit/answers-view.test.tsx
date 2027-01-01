import "vscode-jsonrpc/node";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Told } from "../../src/panel/told.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { FOLDER, type Opened, opened, words } from "../support/panel-page.tsx";
import { digest, FIRST, SECOND, TOLD } from "../support/panel-rounds.ts";

const COUNT = "Say how the reports were counted.";
const SIZE = "The sample size has no reason.";
const CAUSE = "The design cannot show a cause.";
const FILE = "review/round-2/statistics.yaml";
const REFUSED = "statistics.yaml has a remark on line 9 that would go";
const AUTHORS = {
  schema: "manuscript-guard/approve/1",
  authors: [
    { name: "Ada Example", as: "0000-0002-1825-0097" },
    { name: "Li Wei", as: null },
  ],
};
const written = (given: object) => ({
  ...{ result: { exit: 0, line: [] } },
  ...{ schema: "manuscript-guard/review-answer/1", file: FILE, digest: digest("c") },
  ...given,
});
const NEW = { resolved_on: "2026-12-31", overridden: null, overridden_by: null };

/** The point that says this, as a person finds it: its group is opened first. */
const point = (says: string) => {
  const one = screen.getByText(says).closest("li");
  if (!one) throw new Error("no point");
  return within(one);
};
/** What is done in one point, once its page is there. */
function inPoint({ user, answers, says, runs }: Opened, finding: string) {
  const press = async (name: string, given = {}) =>
    user.click(point(finding).getByRole("button", { name: words(`wrote.answer.${name}`, given) }));
  const opens = async () => {
    const group = screen.getByText(finding).closest("details");
    if (!group?.hasAttribute("open")) group?.setAttribute("open", "");
    await press("open_for", { point: finding });
  };
  const chooses = (kind: string) =>
    user.click(point(finding).getByRole("radio", { name: words(`wrote.answer.kinds.${kind}`) }));
  const field = (kind: string) =>
    point(finding).getByRole("textbox", { name: words(`wrote.answer.words.${kind}`) });
  const types = (kind: string, text: string) => user.type(field(kind), text);
  const ends = (json: object | null, exit = 0) => answers({ result: { exit, line: [], json } });
  const refuses = async (said: string) => {
    const { id } = runs().at(-1);
    await says({ method: "job/output", params: { id, stream: "stderr", text: `${said}\n` } });
    await ends(null, 2);
  };
  /** The engine wrote it. */
  const saves = async (given: object) => {
    const { schema, file, digest: now } = written({}) as Record<string, unknown>;
    await ends({ schema, file, digest: now, place: 1, changed: true, instead: null, ...given });
  };
  return { press, opens, chooses, field, types, ends, refuses, saves };
}
const last = ({ runs }: Opened) => runs().at(-1).params;

/** The page, with the form of this point open. */
async function form(finding = COUNT) {
  const page = await opened();
  await page.tells();
  const its = inPoint(page, finding);
  await its.opens();
  return { page, ...its };
}
/** And with who the authors are, once the person leaves the point as it is. */
async function leaving(finding = COUNT, authors: object = AUTHORS) {
  const at = await form(finding);
  await at.chooses("leave");
  await waitFor(() => expect(last(at.page)).toMatchObject({ command: "approve" }));
  await at.ends(authors);
  return at;
}
async function choosesAda({ user }: Opened, finding: string) {
  await user.click(point(finding).getByRole("button", { name: /Who decides this/ }));
  await user.click(await screen.findByRole("option", { name: "Ada Example" }));
}

const STATES: Record<string, () => Promise<unknown>> = {
  "a form with nothing in it": () => form(),
  "a form with nothing in it that was to be saved": async () => (await form()).press("save"),
  "words of what was done": async () => {
    const { chooses, types } = await form();
    await chooses("done");
    await types("done", "Two of us counted.");
  },
  "words that are to go": async () => {
    const { chooses, types, press } = await form();
    await chooses("done");
    await types("done", "Two of us counted.");
    await press("cancel");
  },
  "who the authors are being asked": async () => (await form()).chooses("leave"),
  "who decides": () => leaving(),
  "no author": () => leaving(COUNT, { ...AUTHORS, authors: [] }),
  "who the authors are not said": async () => {
    const { chooses, refuses } = await form();
    await chooses("leave");
    await refuses("authors.yaml is no YAML");
  },
  "an answer that is being saved": async () => {
    const { chooses, types, press } = await form();
    await chooses("done");
    await types("done", "Two of us counted.");
    await press("save");
  },
  "an answer that was refused": async () => {
    const { chooses, types, press, refuses } = await form();
    await chooses("done");
    await types("done", "Two of us counted.");
    await press("save");
    await refuses(REFUSED);
  },
  "an answer that was saved": async () => {
    const { chooses, types, press, saves } = await form();
    await chooses("done");
    await types("done", "Two of us counted.");
    await press("save");
    await saves({ id: "s1", answer: { resolution: "Two of us counted.", ...NEW } });
  },
  "words of a point that has gone": () => orphan(),
  "words from before the app was closed": () => backAgain(),
  "words that could not be read": () => unread(),
  "a record that cannot be written in": async () => {
    const page = await opened();
    await page.tells({ rounds: [closed()] });
  },
};
const BUSY = "The process cannot access the file";

/** What the app kept of the first two points as it was closed: one was changed, one is left as it is. */
function keptStore(): StandInStore {
  const store = new StandInStore();
  const said = "Two of us counted.";
  const all = [
    { mark: { file: FILE, id: "s1", nth: 0 }, kind: "done", done: said, leave: "", from: null },
    { mark: { file: FILE, id: "s2", nth: 0 }, kind: "leave", done: "", leave: said, from: null },
  ];
  store.kept.set(FOLDER, JSON.stringify({ all }));
  return store;
}
async function backAgain() {
  const page = await opened(undefined, keptStore());
  await page.tells();
  await waitFor(() => expect(last(page)).toMatchObject({ command: "approve" }));
  await page.answers({ result: { exit: 0, line: [], json: AUTHORS } });
}
async function unread() {
  const store = keptStore();
  store.says = BUSY;
  const page = await opened(undefined, store);
  await page.tells();
}
/** A round whose first record gives no digest. */
function closed() {
  const round = structuredClone(SECOND);
  const reading = round.reviewers[0]?.readings[0];
  if (!reading) throw new Error("no reading");
  reading.digest = null;
  return round;
}
/** Words are typed for a point, and the record no longer has it. */
async function orphan() {
  const at = await form();
  await at.chooses("done");
  await at.types("done", "Two of us counted.");
  await at.page.press(words("wrote.again"));
  await at.ends({ ...TOLD, rounds: [FIRST] } satisfies Told & { schema: string });
  return at;
}

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what others said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach();
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("before the first answer, the last round says to make every change, then ask for the next", async () => {
  const page = await opened();
  await page.tells();
  const says = screen.getAllByText(words("wrote.answer.before"));
  expect(says).toHaveLength(1);
  expect(says[0]?.closest("details")).toBeNull();
});

test("what was done is written on the person's press, and is there at once", async () => {
  const { page, chooses, types, press, saves, field } = await form();
  const begins = page.runs().length;
  await chooses("done");
  await types("done", "Two of us counted.");
  expect(field("done")).toHaveValue("Two of us counted.");
  expect(page.runs()).toHaveLength(begins);
  await press("save");
  expect(page.runs()).toHaveLength(begins + 1);
  expect(last(page).values).toEqual({
    ...{ answer: "s1", in_: FILE, place: 1, done: "Two of us counted." },
    ...{ record_digest: digest("a"), json: true },
  });
  expect(point(COUNT).getByText(words("wrote.answer.saving"))).toBeInTheDocument();
  expect(point(COUNT).queryByText(words("wrote.answer.saved"))).not.toBeInTheDocument();
  await saves({ id: "s1", answer: { resolution: "Two of us counted.", ...NEW } });
  const now = point(COUNT);
  expect(now.getByText(words("wrote.answer.saved"))).toBeInTheDocument();
  expect(now.getByText("Answered")).toBeInTheDocument();
  expect(now.getByText(/^What was done/)).toHaveTextContent("Two of us counted.");
  expect(now.queryByRole("textbox")).not.toBeInTheDocument();
  // The person goes on from there with the keyboard.
  expect(now.getByRole("button", { name: /^Change the answer/ })).toHaveFocus();
  // The app reads the rest again by itself.
  expect(last(page).values).toEqual({ json: true });
});

test("a point that stopped the submission no longer says that it needs an answer", async () => {
  const { chooses, types, press, saves } = await form(SIZE);
  expect(point(SIZE).getByText(words("wrote.due"))).toBeInTheDocument();
  await chooses("done");
  await types("done", "It is in the Methods.");
  await press("save");
  await saves({ id: "s2", place: 2, answer: { resolution: "It is in the Methods.", ...NEW } });
  expect(point(SIZE).queryByText(words("wrote.due"))).not.toBeInTheDocument();
});

test("where the words of a point still stand, that is said to one who changed the text", async () => {
  const { chooses } = await form();
  const stands = () => point(COUNT).queryByText(words("wrote.answer.stands"));
  expect(stands()).not.toBeInTheDocument();
  await chooses("done");
  expect(stands()).toBeInTheDocument();
  // The person may have changed them in another program since.
  expect(stands()).toHaveTextContent("When this page last read the paper");
  await chooses("leave");
  expect(stands()).not.toBeInTheDocument();
});

test("where they were never in the paper, or are gone, it is not said", async () => {
  const { chooses } = await form(SIZE);
  await chooses("done");
  expect(screen.queryByText(words("wrote.answer.stands"))).not.toBeInTheDocument();
});

test("nothing is saved with no answer, no words or nobody who decides, and what is missing is said", async () => {
  const { page, press, chooses, types } = await leaving();
  const begins = page.runs().length;
  await press("save");
  expect(point(COUNT).getAllByText(words("wrong.missing"))).toHaveLength(2);
  expect(point(COUNT).getByRole("textbox")).toHaveFocus();
  await types("leave", "It is in the protocol.");
  await press("save");
  expect(point(COUNT).getAllByText(words("wrong.missing"))).toHaveLength(1);
  expect(page.runs()).toHaveLength(begins);
  await chooses("done");
  await press("save");
  expect(page.runs()).toHaveLength(begins);
});

test("one who leaves it says who decides, from the authors, with nobody filled in", async () => {
  const { page, types, press } = await leaving();
  await types("leave", "It is in the protocol.");
  const who = point(COUNT).getByRole("button", { name: /Who decides this/ });
  expect(who).toHaveTextContent(words("models.choose"));
  // Two authors that nothing tells apart are not offered, and that is said.
  expect(point(COUNT).getByText("Li Wei").closest("p")).toHaveTextContent(
    words("wrote.answer.alike"),
  );
  await choosesAda(page, COUNT);
  expect(screen.queryByRole("option", { name: "Li Wei" })).not.toBeInTheDocument();
  await press("save");
  expect(last(page).values).toMatchObject({
    ...{ leave: "It is in the protocol.", as_: "0000-0002-1825-0097" },
  });
  expect(last(page).values).not.toHaveProperty("done");
});

test("the words of the one answer are kept while the person looks at the other", async () => {
  const { chooses, types, field } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await chooses("leave");
  expect(field("leave")).toHaveValue("");
  await chooses("done");
  expect(field("done")).toHaveValue("Two of us counted.");
});

test("a refusal is in the engine's words, and what was typed is there still", async () => {
  const { chooses, types, press, refuses, field } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await press("save");
  await refuses(REFUSED);
  const why = point(COUNT).getByRole("alert");
  expect(why).toHaveTextContent(words("wrote.answer.refused.engine"));
  expect(why).toHaveTextContent(REFUSED);
  expect(field("done")).toHaveValue("Two of us counted.");
  await press("cancel");
  await press("drop");
  expect(point(COUNT).queryByRole("alert")).not.toBeInTheDocument();
});

test("where a co-author has answered meanwhile, their answer is shown beside what was typed", async () => {
  const { chooses, types, press, refuses, ends, field } = await form();
  const says = () => point(COUNT).queryByText(words("wrote.answer.other"));
  await chooses("done");
  await types("done", "Two of us counted.");
  await press("save");
  await refuses("it has changed since it was read");
  expect(says()).not.toBeInTheDocument();
  const now = structuredClone(SECOND);
  const reading = now.reviewers[0]?.readings[0];
  if (!reading?.raised[0]) throw new Error("no point");
  reading.digest = digest("e");
  const theirs = { resolution: "We say it in the Methods.", ...NEW };
  reading.raised[0] = { ...reading.raised[0], answered: true, answer: theirs };
  await ends({ ...TOLD, rounds: [FIRST, now] });
  expect(point(COUNT).getByRole("alert")).toHaveTextContent(words("wrote.answer.refused.changed"));
  expect(point(COUNT).getByText("We say it in the Methods.")).toBeInTheDocument();
  // Saved now, theirs would go.
  expect(says()).toBeInTheDocument();
  expect(field("done")).toHaveValue("Two of us counted.");
});

test("an answer is changed from the words it has, and who decided is asked again", async () => {
  const page = await opened();
  await page.tells();
  const { press, field, ends } = inPoint(page, CAUSE);
  await press("change_for", { point: CAUSE });
  expect(field("leave")).toHaveValue("The sentence is about an earlier trial.");
  await waitFor(() => expect(last(page)).toMatchObject({ command: "approve" }));
  await ends(AUTHORS);
  await press("save");
  expect(point(CAUSE).getByText(words("wrong.missing"))).toBeInTheDocument();
  // Nothing of theirs is lost by closing it, so nothing is asked.
  await press("cancel");
  expect(point(CAUSE).queryByRole("textbox")).not.toBeInTheDocument();
  expect(point(CAUSE).getByRole("button", { name: /^Change the answer/ })).toHaveFocus();
});

test("an answer that is taken back leaves its words in the form, with the person in them", async () => {
  const page = await opened();
  await page.tells();
  const { press, field, saves } = inPoint(page, CAUSE);
  await press("back_for", { point: CAUSE });
  expect(last(page).values).toMatchObject({ answer: "a1", take_back: true });
  await saves({
    ...{ file: "review/round-2/adversarial.yaml", id: "a1", answer: null },
    instead: "The sentence is about an earlier trial.",
  });
  expect(point(CAUSE).getByText("No answer")).toBeInTheDocument();
  expect(point(CAUSE).getByText(words("wrote.answer.taken_back"))).toBeInTheDocument();
  expect(field("leave")).toHaveValue("The sentence is about an earlier trial.");
  expect(field("leave")).toHaveFocus();
  // Once the form is closed, its words are in no form.
  await press("cancel");
  await press("drop");
  expect(point(CAUSE).queryByText(words("wrote.answer.taken_back"))).not.toBeInTheDocument();
  expect(point(CAUSE).getByRole("button", { name: /^Answer this point/ })).toHaveFocus();
});

test("what was typed goes only once the person has said so", async () => {
  const { chooses, types, press, field } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await press("cancel");
  expect(point(COUNT).getByText(words("wrote.answer.goes"))).toBeInTheDocument();
  await press("keep");
  expect(field("done")).toHaveValue("Two of us counted.");
  await press("cancel");
  await press("drop");
  expect(point(COUNT).queryByRole("textbox")).not.toBeInTheDocument();
  expect(point(COUNT).getByRole("button", { name: /^Answer this point/ })).toHaveFocus();
});

test("what is typed is there when the person comes back to the page", async () => {
  const { page, chooses, types, ends } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await page.press(words("menu.settings"));
  await page.press(words("menu.panel"));
  await ends(TOLD);
  expect(point(COUNT).getByRole("textbox")).toHaveValue("Two of us counted.");
});

test("words from before the app was closed are said to be there, in a form that is not hidden", async () => {
  await backAgain();
  expect(screen.getByText(words("wrote.answer.is_back", { count: 2 }))).toBeInTheDocument();
  // The one is among the most serious, and the other among those that are closed as the page comes.
  for (const finding of [COUNT, SIZE]) {
    expect(point(finding).getByRole("textbox")).toHaveValue("Two of us counted.");
    expect(screen.getByText(finding).closest("details")).toHaveAttribute("open");
  }
  // Who decides is asked again.
  expect(point(SIZE).getByRole("button", { name: /Who decides this/ })).toHaveTextContent(
    words("models.choose"),
  );
});

test("an earlier round is open where words from before are in it, and closed where none are", async () => {
  const interval = "The interval is not given.";
  const roundOf = () => screen.getByText(interval).closest(".panel-round")?.parentElement;
  const store = new StandInStore();
  const mark = { file: "review/round-1/statistics.yaml", id: "s1", nth: 0 };
  const word = { mark, kind: "done", done: "It is now.", leave: "", from: null };
  store.kept.set(FOLDER, JSON.stringify({ all: [word] }));
  const page = await opened(undefined, store);
  await page.tells();
  expect(roundOf()).toHaveAttribute("open");
  expect(point(interval).getByRole("textbox")).toHaveValue("It is now.");
  cleanup();
  await (await opened()).tells();
  expect(roundOf()).not.toHaveAttribute("open");
});

test("nothing is said to be back that was typed since the app was opened", async () => {
  const { chooses, types } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  expect(screen.queryByText(/before the app was closed/)).not.toBeInTheDocument();
});

test("where what was typed could not be read, that is said, with what Windows says", async () => {
  await unread();
  const said = screen.getByText(words("wrote.answer.on_disk.not_read"), { exact: false });
  expect(said).toHaveTextContent(BUSY);
});

test("where words from before can be read only as an answer is taken back, nothing is, and that is said", async () => {
  const store = new StandInStore();
  const typed = { kind: "done", done: "Two of us counted.", leave: "", from: null };
  const mark = { file: "review/round-2/adversarial.yaml", id: "a1", nth: 0 };
  store.kept.set(FOLDER, JSON.stringify({ all: [{ mark, ...typed }] }));
  store.says = BUSY;
  const page = await opened(undefined, store);
  await page.tells();
  store.says = null;
  const { press, field } = inPoint(page, CAUSE);
  await press("back_for", { point: CAUSE });
  await waitFor(() => expect(field("done")).toHaveValue("Two of us counted."));
  expect(page.runs().filter(({ params }) => params.values?.take_back)).toEqual([]);
  const says = () => point(CAUSE).queryByText(words("wrote.answer.older"));
  expect(says()).toHaveAttribute("role", "status");
  expect(field("done")).toHaveFocus();
  // Once they are thrown away the answer can be taken back.
  await press("cancel");
  await press("drop");
  expect(says()).toBeNull();
  await press("back_for", { point: CAUSE });
  await waitFor(() => expect(last(page).values).toMatchObject({ answer: "a1", take_back: true }));
});

test("words for a point that cannot be answered are shown, and go when the person says", async () => {
  const page = await opened(undefined, keptStore());
  await page.tells({ rounds: [closed()] });
  expect(point(COUNT).getByText("Two of us counted.")).toBeInTheDocument();
  expect(point(COUNT).queryByRole("textbox")).not.toBeInTheDocument();
  await page.press(words("wrote.answer.drop_for", { point: "s1" }));
  expect(point(COUNT).queryByText("Two of us counted.")).not.toBeInTheDocument();
});

test("words of a point that is in no record any more are shown, and go when the person says", async () => {
  const { page } = await orphan();
  expect(screen.queryByText(COUNT)).not.toBeInTheDocument();
  expect(screen.getByText("Two of us counted.")).toBeInTheDocument();
  await page.press(words("wrote.answer.drop_for", { point: "s1" }));
  expect(screen.queryByText("Two of us counted.")).not.toBeInTheDocument();
});

test("while an answer is being saved, nothing else of the page begins", async () => {
  const { page, chooses, types, press } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await press("save");
  const begins = page.runs().length;
  for (const name of [words("wrote.again"), words("panel.look")]) {
    expect(screen.getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
    await page.press(name);
  }
  await inPoint(page, CAUSE).press("back_for", { point: CAUSE });
  expect(page.runs()).toHaveLength(begins);
});

test("one that waits for an agent's tool says so", async () => {
  const { page, chooses, types, press } = await form();
  await chooses("done");
  await types("done", "Two of us counted.");
  await press("save");
  await page.says({
    ...{ method: "job/waiting", params: { id: page.runs().at(-1).id, command: "bind" } },
  });
  expect(point(COUNT).getByText(words("run.waiting", { command: "bind" }))).toBeInTheDocument();
});

test("a record that gives no digest has no form, and the page says why", async () => {
  const page = await opened();
  await page.tells({ rounds: [closed()] });
  expect(point(COUNT).getByText(words("wrote.answer.closed"))).toBeInTheDocument();
  expect(point(COUNT).queryByRole("button")).not.toBeInTheDocument();
  expect(point(CAUSE).getByRole("button", { name: /^Change the answer/ })).toBeInTheDocument();
});

test("the buttons of each point have a name of their own, and no name is long", async () => {
  const round = structuredClone(SECOND);
  const reading = round.reviewers[0]?.readings[0];
  if (!reading?.raised[1]) throw new Error("no point");
  reading.raised[1] = { ...reading.raised[1], finding: `${"Long words. ".repeat(40)}` };
  const page = await opened();
  await page.tells({ rounds: [round] });
  const names = [...document.querySelectorAll('[aria-label^="Answer this point"]')].map(
    (one) => one.getAttribute("aria-label") ?? "",
  );
  expect(names).toHaveLength(4);
  expect(new Set(names).size).toBe(4);
  expect(Math.max(...names.map((one) => one.length))).toBeLessThan(110);
});
