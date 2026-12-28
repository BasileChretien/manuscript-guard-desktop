// Under the text: what the cursor is at, where that is a result or a work.

import "vscode-jsonrpc/node";
import { act, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { UNANSWERED } from "../../src/write/usable-now.ts";
import { USABLE } from "../support/usable.ts";
import { file, opened, readable, writing } from "../support/write-page.tsx";
import { MAIN, MORE, numberChecks } from "../support/writing.ts";

const card = () => document.querySelector(".code-here > [role=status]");

/** The page of a text of a paper that has results and works. */
async function withResults(usable: object = USABLE) {
  const { live, server } = numberChecks();
  server.usable = { says: usable };
  const app = await writing(undefined, live);
  await waitFor(() => expect(live.state.kind).toBe("on"));
  const comes = (name: string | null) => act(async () => app.editor().comes(name));
  return { ...app, live, server, comes };
}

test("with the cursor on a value, the page says what it is and which file gave it", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  expect(card()).toHaveRole("status");
  expect(card()).toBeEmptyDOMElement();
  await app.comes("results.age.mean");
  expect(card()).toHaveTextContent(
    /^63.4 results.age.mean ?A value. Unit: years. It comes from results\/main.json, which analysis\/01_age.R wrote.$/,
  );
  await readable(app.view.container);
  await app.comes("results.age.low");
  expect(card()).toHaveTextContent("A value. The low end of the interval of results.age.mean.");
  await app.comes("lit.age.mean");
  expect(card()).toHaveTextContent(
    "A value. It was taken from Smith and Ito, 2020. It comes from literature/ledger.yaml.",
  );
  await app.comes(null);
  expect(card()).toBeEmptyDOMElement();
});

test("each kind of code is said for what it is", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  for (const [name, says] of [
    [
      "table.baseline",
      /^Table 1 table.baseline Who took part ?A table. The build puts all of it here./,
    ],
    ["figure.flow", /^figure.flow ?A figure. The build puts it here./],
    ["ref.table.baseline", /It names a table or a figure. The build gives the number./],
    ["num.table.baseline", /It is the number of a table or a figure, which the build gives./],
    ["method.model", /^method.model ?It says which step .* Nothing is printed for it./],
    ["statement.ai_use", /A statement that the build writes from the records of the project./],
    ["smith2020", /^Smith and Ito, 2020 smith2020 On visits ?A work that is cited./],
  ] as const) {
    await app.comes(name);
    expect(card()).toHaveTextContent(says);
  }
});

test("the number of a table is said to be that of the last save, while there is more", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  const OLD = "Its number is that of the paper as last saved.";
  for (const name of ["table.baseline", "ref.table.baseline", "num.table.baseline"]) {
    await app.comes(name);
    expect(card()).not.toHaveTextContent(OLD);
  }
  await app.type("# Methods\n\nWe counted everybody.\n");
  for (const name of ["table.baseline", "ref.table.baseline", "num.table.baseline"]) {
    await app.comes(name);
    expect(card()).toHaveTextContent(OLD);
  }
  // A table that is not saved in another file of the paper is counted too.
  await app.user.click(file(MORE));
  await screen.findByRole("heading", { level: 2, name: MORE });
  await app.comes("table.baseline");
  expect(card()).toHaveTextContent(OLD);
  // A figure that has none yet, and a value, whose number is that of the analysis.
  for (const name of ["figure.flow", "results.age.mean"]) {
    await app.comes(name);
    expect(card()).not.toHaveTextContent(OLD);
  }
});

test("where the engine does not answer, the page says that they are shown as written", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  app.server.usable = null;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await app.changes({});
    await act(async () => void (await vi.advanceTimersByTimeAsync(UNANSWERED)));
  } finally {
    vi.useRealTimers();
  }
  expect(await screen.findByText(/^The engine has not said yet what the numbers/)).toBeVisible();
  expect(app.editor().usable).toBeNull();
});

test("where the engine cannot say what they stand for, the page says so with its words", async () => {
  const app = await withResults({ results: [], works: [], why: "paper.yaml: no such stage" });
  expect(await screen.findByText(/^The engine could not read what the numbers/)).toBeVisible();
  expect(screen.getByText("paper.yaml: no such stage")).toHaveAttribute("data-from", "engine");
  expect(app.editor().usable).toBeNull();
  await readable(app.view.container);
  // It is put right in the folder, and asked again.
  app.server.usable = { says: USABLE };
  await app.changes({});
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  expect(screen.queryByText(/^The engine could not read what the numbers/)).toBeNull();
});

test("after a save it is asked again, as the number of a table is that of its place", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.server.askedUsable).toHaveLength(1));
  await app.type("# Methods\n\nWe counted everybody.\n");
  await app.press("Save");
  await waitFor(() => expect(app.server.askedUsable).toHaveLength(2));
});

test("where the live checks have stopped, what was shown stands until a file changes", async () => {
  const app = await withResults();
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  app.server.event({ kind: "ended", status: 1, broken: null });
  await screen.findByText(/^The live checks have stopped/);
  const CODES = /^The text shows its numbers and citations as they are written/;
  expect(app.editor().usable).not.toBeNull();
  expect(screen.queryByText(CODES)).toBeNull();
  await app.changes({ [MAIN]: "# Methods\n\nWe counted again.\n" });
  expect(await screen.findByText(CODES)).toBeVisible();
  expect(app.editor().usable).toBeNull();
  await app.press("Start them again");
  await waitFor(() => expect(app.editor().usable).not.toBeNull());
  expect(screen.queryByText(CODES)).toBeNull();
});

test("of a LaTeX file nothing is asked, and nothing is said under it", async () => {
  const { live, server } = numberChecks();
  const app = await opened(undefined, live);
  app.shell.texts.format = "latex";
  await app.press("Write");
  await screen.findByRole("heading", { level: 2, name: MAIN });
  await waitFor(() => expect(live.state.kind).toBe("on"));
  expect(card()).toBeNull();
  expect(server.askedUsable).toEqual([]);
});
