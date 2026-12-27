// What was found in a text, beside it on the page where the paper is written.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { checkedIn } from "../support/live.ts";
import { FOUND, NEXT, opened, readable, TYPED, writing } from "../support/write-page.tsx";
import { MAIN, numberChecks, ROOT, StandInFolder } from "../support/writing.ts";

const SAVED = "All of this text is saved.";
const NUMBERS = "# Results\n\nOf 45 visits, 120 were late.\n";
const PATH = `${ROOT.replaceAll("/", "\\")}\\${MAIN.replaceAll("/", "\\")}`;
const panel = () => screen.getByRole("region", { name: "Findings in this text" });
const listed = () =>
  within(panel())
    .queryAllByRole("listitem")
    .map((one) => one.querySelector(".finding-says")?.textContent);
const LEFT = "'45' is not bound to any source";
const LATE = "'120' is not bound to any source";

/** The page of a text with two numbers, read by the live checks. */
async function withNumbers() {
  const { live, server } = numberChecks();
  const app = await writing(undefined, live);
  await app.type(NUMBERS);
  await waitFor(() => expect(listed()).toEqual([LEFT, LATE]));
  /** The keys of a person, as the page hears them. */
  const key = (key: string, more = {}) =>
    act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key, ...more })));
  return { ...app, live, server, key };
}

test("a number is found as it is typed, and its button leads to it in the text", async () => {
  const app = await withNumbers();
  expect(within(panel()).getByText(/^The live checks read your numbers/)).toHaveRole("status");
  expect(app.editor().underlined).toEqual(["45", "120"]);
  const [, late] = within(panel()).getAllByRole("button", { name: "Go to it in the text" });
  if (!late) throw new Error("it has no button");
  expect(late).toHaveAccessibleDescription(LATE);
  await app.user.click(late);
  expect(app.editor().led).toBe(app.editor().marked.marks[1]);
  const [first, second] = within(panel()).getAllByRole("listitem");
  await waitFor(() => expect(second).toHaveAttribute("aria-current", "true"));
  expect(first).not.toHaveAttribute("aria-current");
  await readable(app.view.container);
  // Bound, it is no longer said.
  await app.type("# Results\n\nOf {{n}} visits, 120 were late.\n");
  await waitFor(() => expect(listed()).toEqual([LATE]));
});

test("F8 leads to the next and says which it is, but not in a word that is being written", async () => {
  const app = await withNumbers();
  await app.key("F8", { isComposing: true });
  await app.key("F8", { ctrlKey: true });
  expect(app.editor().led).toBeNull();
  await app.key("F8");
  expect(screen.getByText(/^Finding 1 of 2\./)).toHaveTextContent(LEFT);
  await app.key("F8");
  expect(screen.getByText(/^Finding 2 of 2\./).closest("[role=status]")).not.toBeNull();
  await app.key("F8", { shiftKey: true });
  expect(screen.getByText(/^Finding 1 of 2\./)).toBeInTheDocument();
  await app.type("None.\n");
  await waitFor(() => expect(listed()).toEqual([]));
  await app.key("F8");
  expect(screen.getByText("There is no finding to go to in this text.")).toBeInTheDocument();
});

test("after a save, what the whole check finds is beside it, with the tool that answers it", async () => {
  const app = await withNumbers();
  await app.press("Save");
  await app.changes({ [MAIN]: NUMBERS });
  const more = {
    ...{ gate: "G9", code: "no-abstract", severity: "warn", path: PATH, key: "a" },
    ...{ message: "there is no abstract", hint: "write one" },
    route: { skill: null, command: ["build"], who: "agent" },
  };
  await app.ends("check", { ...FOUND, ok: false, findings: [...checkedIn(NUMBERS, PATH), more] });
  await app.ends("next", NEXT);
  await waitFor(() => expect(listed()).toEqual([LEFT, LATE, "there is no abstract"]));
  // One of the whole file has no place to go to, and says its file.
  const last = within(panel()).getAllByRole("listitem").at(-1);
  if (!last) throw new Error("it is not listed");
  expect(within(last).queryByRole("button", { name: "Go to it in the text" })).toBeNull();
  expect(last).toHaveTextContent("manuscript");
  await app.user.click(within(last).getByRole("button", { name: /build/ }));
  expect(await screen.findByRole("heading", { level: 1 })).not.toHaveTextContent("Write");
});

test("it says that nothing was found only where that is so of the text as it is", async () => {
  const { live } = numberChecks();
  const app = await writing(undefined, live);
  const NOTHING = /^The engine found nothing in this text/;
  expect(await screen.findByText(NOTHING)).toHaveTextContent("does not say that it is right");
  await app.type(TYPED);
  await waitFor(() => expect(screen.queryByText(NOTHING)).toBeNull());
  await app.press("Save");
  // Nothing was heard of the folder yet, and no check has begun.
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  expect(await screen.findByText(/^This is from before the last change/)).toHaveRole("status");
  expect(screen.queryByText(NOTHING)).toBeNull();
  await app.changes({ [MAIN]: TYPED });
  expect(screen.getByText(/^This is from before the last change/)).toHaveRole("status");
  expect(screen.queryByText(NOTHING)).toBeNull();
  await app.ends("check", FOUND);
  await app.ends("next", NEXT);
  expect(await screen.findByText(NOTHING)).toBeInTheDocument();
  expect(screen.queryByText(/^This is from before/)).toBeNull();
  // The next check fails: what it would have said is not known.
  await app.changes({ [MAIN]: `${TYPED}More.\n` });
  await app.ends("check", { ok: "neither" });
  await app.ends("next", NEXT);
  expect(await screen.findByText(/^The paper could not be checked/)).toHaveRole("status");
  expect(screen.queryByText(NOTHING)).toBeNull();
});

test("nor is it said beside a file that cannot be read any more", async () => {
  const { live } = numberChecks();
  const app = await writing(undefined, live);
  const NOTHING = /^The engine found nothing in this text/;
  await screen.findByText(NOTHING);
  const said = "it is not UTF-8";
  app.shell.texts.instead.set("text/read", { kind: "refused", code: -32602, said, data: null });
  await app.changes({ [MAIN]: "\ufffd" });
  await app.ends("check", FOUND);
  await app.ends("next", NEXT);
  await waitFor(() => expect(screen.queryByText(/^This is from before/)).toBeNull());
  expect(screen.getByText(/^Nothing is saved while the file cannot be read/)).toBeInTheDocument();
  expect(screen.queryByText(NOTHING)).toBeNull();
});

test("where the live checks stop, that is said with why, and they can be started again", async () => {
  const app = await withNumbers();
  app.server.event({ kind: "log", line: "Traceback: it fell" });
  app.server.event({ kind: "ended", status: 1, broken: null });
  expect(await screen.findByText(/^The live checks have stopped/)).toHaveRole("status");
  // The list is drawn after what the page says.
  await waitFor(() => expect(listed()).toEqual([]));
  await app.user.click(screen.getByText("Why they stopped"));
  expect(screen.getByText("Traceback: it fell")).toBeVisible();
  await readable(app.view.container);
  // The text is typed and saved all the same.
  await app.type(TYPED);
  await app.press("Save");
  expect(await screen.findByText(SAVED)).toBeInTheDocument();
  await app.type(NUMBERS);
  await app.press("Start them again");
  expect(screen.getByRole("heading", { name: "Findings in this text" })).toHaveFocus();
  await waitFor(() => expect(listed()).toEqual([LEFT, LATE]));
});

test("a number that both checks find is listed once where the live checks start in the middle of the writing", async () => {
  const { live, server } = numberChecks();
  const folder = new StandInFolder();
  const app = await opened(folder, live);
  app.shell.texts.files.set(MAIN, NUMBERS);
  await app.changes({});
  await app.ends("check", { ...FOUND, ok: false, findings: checkedIn(NUMBERS, PATH) });
  await app.ends("next", NEXT);
  await app.press("Write");
  await waitFor(() => expect(listed()).toEqual([LEFT, LATE]));
  await app.type(NUMBERS.replace("visits", "late visits"));
  server.event({ kind: "ended", status: 1, broken: null });
  await app.press("Start them again");
  await waitFor(() => expect(live.state.kind).toBe("on"));
  await waitFor(() => expect(listed()).toEqual([LEFT, LATE]));
  // Bound while they were not there, it is gone once they are.
  server.event({ kind: "ended", status: 1, broken: null });
  await screen.findByText(/^The live checks have stopped/);
  await app.type(NUMBERS.replace("45", "{{n}}"));
  await app.press("Start them again");
  await waitFor(() => expect(listed()).toEqual([LATE]));
});

test("a LaTeX file is said to be read only when it is saved", async () => {
  const { live } = numberChecks();
  const app = await opened(undefined, live);
  app.shell.texts.format = "latex";
  await app.press("Write");
  expect(await screen.findByText(/^The live checks do not read a LaTeX file/)).toHaveRole("status");
});

test("the live checks end with the project, and begin with the page for writing", async () => {
  const { live, server } = numberChecks();
  const app = await opened(undefined, live);
  expect(server.asked).toEqual([]);
  await app.press("Write");
  await waitFor(() => expect(live.state.kind).toBe("on"));
  await app.press("Back to the project");
  expect(live.state.kind).toBe("on");
  await app.press("Open another project");
  expect(live.state.kind).toBe("off");
  await waitFor(() => expect(server.asked.at(-1)).toBe("stop"));
});
