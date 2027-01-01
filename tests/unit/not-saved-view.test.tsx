// What the page says of the answers that are typed and not saved, where this computer does not let them be
// kept, read or removed.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { NOT_DONE, ROOT, round, said, UNANSWERED } from "../support/respond.ts";
import { answering, shown } from "../support/respond-page.tsx";

const IN_USE = "The file is in use.";
const UNREAD = /is kept on this computer, and could not be read/;
const OTHER = "C:\\papers\\two";
const TWO = said([round(1, { reviewers: [{ id: "reviewer-1", points: [UNANSWERED, NOT_DONE] }] })]);
/** One answer as the app keeps it, for the second of those points. */
const typed = (answer: string) =>
  JSON.stringify({
    all: [
      {
        ...{ round: 1, key: "reviewer-1 2.1", id: "2.1", reviewer: "reviewer-1" },
        ...{ typed: { answer }, from: { comment: "", answer: "" } },
      },
    ],
  });

type App = Awaited<ReturnType<typeof answering>>;
const answer = async (app: App, text: string) => {
  const field = within(shown()).getByLabelText(/^The answer/);
  await app.user.clear(field);
  await app.user.click(field);
  await app.user.paste(text);
};
const drop = async (app: App) => {
  await app.press("Drop what I typed");
  await app.press("Yes, drop it");
};
const keep = (app: App) => act(() => app.rounds.drafts.keepNow());
/** Everyone can read the page as it is now, and every word of it can be translated. */
const look = async (app: App) => {
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(app.view.container)).toEqual([]);
  await act(() => i18n.changeLanguage("en"));
};

afterEach(() => i18n.changeLanguage("en"));

test("an answer that was dropped and could not be removed is not said to be lost", async () => {
  const answers = new StandInStore();
  const app = await answering(TWO, { answers });
  await answer(app, "Forty adults.");
  await keep(app);
  answers.opens(ROOT, IN_USE);
  await drop(app);
  expect(await screen.findByText(/could not be removed/)).toHaveTextContent(
    /^What you typed for the points is saved or dropped, and could not be removed from this computer yet\. The app tries again\. If you close it before that is done, what you dropped may be here again the next time\. The file is in use\.$/,
  );
  expect(screen.queryByText(/could not be kept/)).toBeNull();
  await look(app);
  answers.open = null;
  await keep(app);
  expect(screen.queryByText(/could not be removed/)).toBeNull();
  expect(answers.kept.size).toBe(0);
});

test("that one of them is still there is said beside another that is typed, and at the next project", async () => {
  const answers = new StandInStore();
  const app = await answering(TWO, { answers });
  await answer(app, "Forty adults.");
  await app.press(/^2\.1 /);
  await answer(app, "Another.");
  await keep(app);
  answers.opens(ROOT, IN_USE);
  await drop(app);
  await keep(app);
  expect(screen.getByText(/could not be removed/)).toHaveTextContent(
    /^Words you typed for a point, and saved or dropped since, could not be removed from this computer yet\. The app tries again\. The file is in use\.$/,
  );
  expect(screen.getByText(/^What you typed for 1 point is not saved/)).toBeVisible();
  await look(app);
  await act(() => app.rounds.drafts.enter(OTHER));
  expect(screen.getByText(/could not be removed/)).toHaveTextContent(
    `Words you typed for the points of another project, and saved or dropped since, could not be removed from this computer yet. The app tries again. The project is in this folder: ${ROOT} ${IN_USE}`,
  );
  await look(app);
});

test("an earlier copy that cannot be removed is said, here and at the next project", async () => {
  const answers = new StandInStore();
  answers.kept.set(ROOT, typed("Another."));
  answers.older.set(ROOT, "older");
  answers.open = { letter: "older", says: IN_USE };
  const app = await answering(TWO, { answers });
  expect(await screen.findByText(/could not be removed/)).toHaveTextContent(
    "An earlier copy of what you typed for the points could not be removed from this computer yet. It may have words you saved or dropped. The app tries again. The file is in use.",
  );
  await look(app);
  await act(() => app.rounds.drafts.enter(OTHER));
  expect(screen.getByText(/could not be removed/)).toHaveTextContent(
    `An earlier copy of what you typed for the points of another project could not be removed from this computer yet. It may have words you saved or dropped. The app tries again. The project is in this folder: ${ROOT} ${IN_USE}`,
  );
  await look(app);
});

test("what could not be read can be dropped, and the person is led on from there", async () => {
  const answers = new StandInStore();
  answers.kept.set(ROOT, "{");
  const app = await answering(TWO, { answers });
  expect(await screen.findByText(UNREAD)).toBeVisible();
  await app.press("Drop what could not be read");
  await look(app);
  await app.press("No, keep it");
  expect(answers.kept.size).toBe(1);
  await app.press("Drop what could not be read");
  await app.press("Yes, drop it");
  expect(screen.queryByText(UNREAD)).toBeNull();
  expect(screen.getByText("What could not be read is dropped.")).toHaveFocus();
  await waitFor(() => expect(answers.kept.size).toBe(0));
  await look(app);
});

test("nor is anything said to be unread once something is typed in its place", async () => {
  const answers = new StandInStore();
  answers.kept.set(ROOT, "{");
  const app = await answering(TWO, { answers });
  await screen.findByText(UNREAD);
  await answer(app, "Forty adults.");
  expect(screen.queryByText(UNREAD)).toBeNull();
  await keep(app);
  expect(answers.kept.get(ROOT)).toContain("Forty adults.");
});
