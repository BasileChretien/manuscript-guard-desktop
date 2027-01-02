// What the panel's page says of the answers that are typed and not saved, where this computer does not let
// them be kept, read or removed.

import "vscode-jsonrpc/node";
import { act, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { FILE } from "../support/panel-answers.ts";
import { FOLDER, type Opened, opened, words } from "../support/panel-page.tsx";
import { SECOND, TOLD } from "../support/panel-rounds.ts";

const IN_USE = "The file is in use.";
const OTHER = "C:/papers/two";
const COUNTED = "Two of us counted.";
const UNREAD = /is kept on this computer, and could not be read/;
const STAYS = /could not be removed/;

/** One answer as the app keeps it. */
const kept = (id: string, done = COUNTED) => ({
  mark: { file: FILE, id, nth: 0 },
  ...{ kind: "done", done, leave: "", from: null },
});
function withKept(...all: object[]): StandInStore {
  const store = new StandInStore();
  store.kept.set(FOLDER, JSON.stringify({ all }));
  return store;
}
/** The page, with a round whose points have no form: what was typed for them can only be thrown away. */
async function told(store: StandInStore) {
  const page = await opened(undefined, store);
  const round = structuredClone(SECOND);
  const reading = round.reviewers[0]?.readings[0];
  if (!reading) throw new Error("no reading");
  reading.digest = null;
  await page.tells({ rounds: [round] });
  return page;
}
const drop = (page: Opened, id: string) =>
  page.press(words("wrote.answer.drop_for", { point: id }));
const keep = ({ panel }: Opened) => act(() => panel.answers.keepNow());
/** The person asks what was written of another paper. */
async function goesElsewhere(page: Opened) {
  await page.names(OTHER);
  await page.press(words("wrote.show"));
  await page.answers({ result: { exit: 0, line: [], json: TOLD } });
}
/** Everyone can read the page as it is now, and every word of it can be translated. */
async function look() {
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(document.body)).toEqual([]);
  await act(() => i18n.changeLanguage("en"));
}

afterEach(() => i18n.changeLanguage("en"));

test("an answer that was thrown away and could not be removed is not said to be lost", async () => {
  const store = withKept(kept("s1"));
  const page = await told(store);
  store.opens(FOLDER, IN_USE);
  await drop(page, "s1");
  expect(await screen.findByText(STAYS)).toHaveTextContent(
    /^What you typed for these points is saved or thrown away, and could not be removed from this computer yet\. The app tries again\. If you close it before that is done, what you threw away may be here again the next time\. The file is in use\.$/,
  );
  expect(screen.queryByText(/could not be kept/)).toBeNull();
  await look();
  store.open = null;
  await keep(page);
  expect(screen.queryByText(STAYS)).toBeNull();
  expect(store.kept.size).toBe(0);
});

test("that one of them is still there is said beside another that is typed, and at the next paper", async () => {
  const store = withKept(kept("s1"), kept("s2", "Another."));
  const page = await told(store);
  store.opens(FOLDER, IN_USE);
  await drop(page, "s1");
  await keep(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    /^Words you typed for a point, and saved or threw away since, could not be removed from this computer yet\. The app tries again\. The file is in use\.$/,
  );
  await look();
  await goesElsewhere(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `Words you typed for the panel of another paper, and saved or threw away since, could not be removed from this computer yet. The app tries again. The paper is in this folder: ${FOLDER} ${IN_USE}`,
  );
  await look();
});

test("an earlier copy that cannot be removed is said, here and at the next paper", async () => {
  const store = withKept(kept("s1"));
  store.older.set(FOLDER, "older");
  store.open = { letter: "older", says: IN_USE };
  const page = await told(store);
  await keep(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    "An earlier copy of what you typed for these points could not be removed from this computer yet. It may have words you saved or threw away. The app tries again. The file is in use.",
  );
  await look();
  await goesElsewhere(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `An earlier copy of what you typed for the panel of another paper could not be removed from this computer yet. It may have words you saved or threw away. The app tries again. The paper is in this folder: ${FOLDER} ${IN_USE}`,
  );
  await look();
});

test("one that could not be kept is said to be lost if the app is closed", async () => {
  const store = withKept(kept("s1"), kept("s2", "Another."));
  const page = await told(store);
  store.says = IN_USE;
  await drop(page, "s1");
  await keep(page);
  expect(screen.getByText(/could not be kept/)).toHaveTextContent(
    `${words("wrote.answer.on_disk.not_kept")} ${IN_USE}`,
  );
  await look();
});

test("what could not be read can be thrown away, and the person is led on from there", async () => {
  const store = new StandInStore();
  store.kept.set(FOLDER, "{");
  const page = await told(store);
  expect(screen.getByText(UNREAD)).toBeVisible();
  await page.press("Throw away what could not be read");
  await look();
  await page.press("No, keep it");
  expect(store.kept.size).toBe(1);
  await page.press("Throw away what could not be read");
  await page.press("Yes, throw it away");
  expect(screen.queryByText(UNREAD)).toBeNull();
  expect(screen.getByText("What could not be read is thrown away.")).toHaveFocus();
  await waitFor(() => expect(store.kept.size).toBe(0));
  await look();
});
