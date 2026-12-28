// "Put a result here" and "Cite a work": what there is to choose, and where it goes.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { MOST } from "../../src/write/PutOne.tsx";
import { USABLE } from "../support/usable.ts";
import { AT_FIRST, readable, writing } from "../support/write-page.tsx";
import { numberChecks } from "../support/writing.ts";

const RESULT = "Put a result here";
const WORK = "Cite a work";
const dialog = () => screen.findByRole("dialog");
const rows = () => screen.queryAllByRole("option").map((one) => one.textContent?.trim());
const says = () => within(screen.getByRole("dialog")).getByRole("status").textContent;

/** The page of a text of a paper that has results and works. */
async function withResults(usable: object = USABLE, format = "markdown") {
  const { live, server } = numberChecks();
  server.usable = { says: usable };
  const app = await writing(undefined, live, format);
  await waitFor(() => expect(live.state.kind).toBe("on"));
  return { ...app, live, server };
}

test("a result is found by its value, its name or its title, and goes where the person was", async () => {
  const app = await withResults();
  await app.press(RESULT);
  expect(await dialog()).toHaveAccessibleName(RESULT);
  await waitFor(() => expect(rows()).toHaveLength(USABLE.results.length));
  expect(says()).toBe("9 found.");
  expect(rows()[0]).toBe("63.4 results.age.meanA value. Unit: years.");
  expect(rows()[1]).toMatch(/A value. The low end of the interval of results.age.mean.$/);
  expect(rows()[3]).toBe("Table 1 table.baselineWho took part");
  expect(rows()[4]).toBe("figure.flow A figure. The build puts it here.");
  // The search has the focus from the start. Enter takes none while there are many.
  await app.user.keyboard("{Enter}");
  expect(rows()).toHaveLength(USABLE.results.length);
  await app.user.keyboard("took part");
  expect(rows()).toHaveLength(3);
  await app.user.clear(screen.getByRole("searchbox"));
  await app.user.keyboard("63.4{Enter}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(app.editor().text).toBe(`${AT_FIRST}{{results.age.mean}}`);
  expect(app.editor().focused).toBe(1);
  expect(screen.getByText("Not saved yet. Press Ctrl+S, or the button.")).toBeInTheDocument();
});

test("a work is cited, by a press on it", async () => {
  const app = await withResults();
  await app.press(WORK);
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(rows()[0]).toBe("Smith and Ito, 2020 smith2020On visits");
  expect(rows()[1]).toBe("田中, 2021 tanaka2021");
  await readable(document.body);
  await app.user.click(screen.getByRole("option", { name: /田中/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(app.editor().text).toBe(`${AT_FIRST}[@tanaka2021]`);
});

test("closed without a choice, it changes nothing, and the button has the focus again", async () => {
  const app = await withResults();
  for (const close of [() => app.press("Close"), () => app.user.keyboard("{Escape}")]) {
    await app.press(RESULT);
    await waitFor(() => expect(rows()).toHaveLength(9));
    await close();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(async () => expect(await app.button(RESULT)).toHaveFocus());
  }
  expect(app.editor().text).toBe(AT_FIRST);
  expect(app.editor().focused).toBe(0);
});

test("the person sees where it goes, or what it takes the place of", async () => {
  const app = await withResults();
  await app.press(RESULT);
  await screen.findByText("It goes on the empty line where the cursor is.");
  await app.press("Close");
  await app.type("Aged {{results.age.low}} to 63.4 years.\n");
  const from = app.editor().text.indexOf("63.4");
  app.editor().selected = [from, from + "63.4".length];
  await app.press(RESULT);
  // What was typed by hand is looked for, so that its result is the one that is offered.
  await waitFor(() => expect(rows()).toEqual([expect.stringMatching(/^63.4 results.age.mean/)]));
  expect(await dialog()).toHaveTextContent(
    "It takes the place of “63.4”: Aged 61.9 to 63.4 years.",
  );
  expect((await dialog()).querySelector("mark")).toHaveTextContent(/^63.4$/);
  await app.user.keyboard("{Enter}");
  expect(app.editor().text).toBe("Aged {{results.age.low}} to {{results.age.mean}} years.\n");
  await app.press(RESULT);
  await waitFor(() => expect(rows()).toHaveLength(9));
  expect(await dialog()).toHaveTextContent("It goes where the mark is: Aged 61.9 to 63.4 years.");
  // The mark is said to who does not see it, between the words it stands between.
  const mark = screen.getByRole("img", { name: "here" });
  expect(mark.previousSibling).toHaveTextContent(/^Aged 61.9 to 63.4$/);
  await app.press("Close");
  // What finds nothing is not looked for.
  app.editor().selected = [0, 4];
  await app.press(RESULT);
  await waitFor(() => expect(rows()).toHaveLength(9));
  expect(screen.getByRole("searchbox")).toHaveValue("");
});

test("the whole of a number or of a name is shown, and it is what is looked for", async () => {
  const app = await withResults();
  const search = () => screen.findByRole("searchbox");
  // Half of a number is selected: a double-click does that.
  await app.type("Aged 63.4 years.\n");
  app.editor().selected = [5, 7];
  await app.press(RESULT);
  // Said with the search as well, to somebody who does not see the window.
  expect(await search()).toHaveAccessibleDescription(
    "It takes the place of “63.4”: Aged 63.4 years.",
  );
  expect(await search()).toHaveValue("63.4");
  await app.user.keyboard("{Enter}");
  expect(app.editor().text).toBe("Aged {{results.age.mean}} years.\n");
  // A name that was begun.
  await app.type("Aged {{age.me");
  app.editor().selected = [13, 13];
  await app.press(RESULT);
  expect(await search()).toHaveAccessibleDescription(/^It takes the place of “age.me”: Aged/);
  expect(await search()).toHaveValue("age.me");
  await app.press("Close");
  // A name that is whole goes too, and whoever changes it wants another.
  await app.type("Aged {{results.age.low}} years.\n");
  app.editor().selected = [22, 22];
  await app.press(RESULT);
  expect(await search()).toHaveAccessibleDescription(
    /^It takes the place of “results.age.low”: Aged/,
  );
  expect(await search()).toHaveValue("");
  await app.press("Close");
  // A work that is cited stays, and the mark is where the other joins it.
  await app.type("As before [@smith2020].\n");
  app.editor().selected = [22, 22];
  await app.press(WORK);
  expect(await search()).toHaveAccessibleDescription(/^It goes where the mark is: As before/);
  const { previousSibling, nextSibling } = screen.getByRole("img", { name: "here" });
  expect(previousSibling).toHaveTextContent(/^As before \[Smith and Ito, 2020$/);
  expect(nextSibling).toHaveTextContent(/^\]\.$/);
  await app.press("Close");
  app.editor().selected = [12, 21];
  await app.press(WORK);
  expect(await search()).toHaveAccessibleDescription(/^It takes the place of “smith2020”/);
});

test("in LaTeX the line stands as it is written, as in the text itself", async () => {
  const app = await withResults(USABLE, "latex");
  await app.type("Aged \\textbf{{results.age.mean}} years.");
  await app.press(RESULT);
  await waitFor(() => expect(rows()).toHaveLength(9));
  expect(await dialog()).toHaveTextContent(
    "It goes where the mark is: Aged \\textbf{{results.age.mean}} years.",
  );
});

test("with nothing to choose from it says why, and with nothing found it says so", async () => {
  const app = await withResults({ ...USABLE, results: [], works: USABLE.works });
  await app.press(RESULT);
  expect(await screen.findByText(/^This project has no result yet/)).toHaveRole("alert");
  expect(screen.queryByRole("searchbox")).toBeNull();
  await app.press("Close");
  await app.press(WORK);
  await waitFor(() => expect(rows()).toHaveLength(3));
  await app.user.keyboard("nobody");
  expect(rows()).toEqual([]);
  expect(says()).toBe("0 found.");
  await app.user.keyboard("{Enter}");
  expect(await dialog()).toBeVisible();
  await app.press("Close");
  app.server.usable = { says: { ...USABLE, works: [] } };
  await app.press(WORK);
  expect(await screen.findByText(/^This project has no work to cite yet/)).toHaveRole("alert");
  await app.press("Close");
  app.server.usable = { refuses: "paper.yaml: line 3 cannot be read" };
  await app.press(WORK);
  expect(await screen.findByText("paper.yaml: line 3 cannot be read")).toHaveAttribute(
    "data-from",
    "engine",
  );
});

test("it says that the live checks have stopped, and lists once they run again", async () => {
  const app = await withResults();
  await act(async () => app.server.event({ kind: "ended", status: 1, broken: null }));
  await waitFor(() => expect(app.live.state.kind).toBe("stopped"));
  await app.press(RESULT);
  expect(await within(await dialog()).findByRole("alert")).toHaveTextContent(
    /^The live checks have stopped, and the list comes from them./,
  );
  await app.user.click(within(await dialog()).getByRole("button", { name: "Start them again" }));
  await waitFor(() => expect(rows()).toHaveLength(9));
});

test("of a long list the first are shown, and all of them are searched", async () => {
  const [one] = USABLE.results;
  const many = Array.from({ length: 1_200 }, (_, at) => ({ ...one, name: `results.n${at}` }));
  const app = await withResults({ ...USABLE, results: many });
  await app.press(RESULT);
  await waitFor(() => expect(rows()).toHaveLength(MOST));
  expect(says()).toBe("1,200 found. These are the first 100: type more to find the others.");
  await app.user.keyboard("n1199");
  expect(rows()).toEqual([expect.stringContaining("results.n1199")]);
});
