import "vscode-jsonrpc/node";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { inFolder } from "../../src/commands/paths.ts";
import { i18n } from "../../src/i18n/index.ts";
import { FigureScreen } from "../../src/send/FigureScreen.tsx";
import { FiguresLine } from "../../src/send/FiguresLine.tsx";
import { FiguresOfPapers } from "../../src/send/figures.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  AGES,
  FLOW,
  figure,
  filing,
  finding,
  looked,
  QUESTIONS,
  REVIEWS,
  reading,
  SECOND,
  says,
  told,
} from "../support/figures.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { ready } from "../support/respond-page.tsx";
import { CAPABLE } from "../support/send.ts";
import { DOCUMENT } from "../support/shell.ts";

/** What the browser does for a picture, which the tests' own does not. */
const drawn = { made: [] as Blob[], revoked: [] as string[] };
beforeAll(() => {
  URL.createObjectURL = (blob) => `blob:${drawn.made.push(blob as Blob)}`;
  URL.revokeObjectURL = (url) => void drawn.revoked.push(url);
});
afterAll(() => {
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});
afterEach(() => i18n.changeLanguage("en"));

const [VALUES, READABLE] = QUESTIONS.map(({ asks }) => asks) as [string, string];

type Given = Pick<Parameters<typeof FigureScreen>[0], "figures" | "project" | "documents" | "text">;

/** Both, as the person goes from one to the other. */
function Host(given: Given) {
  const [at, setAt] = useState<string | null>(null);
  if (at === null) return <FiguresLine {...given} toFigure={setAt} />;
  const capabilities = DOCUMENT as never;
  return <FigureScreen {...given} {...{ capabilities, file: at }} back={() => setAt(null)} />;
}

/** The line and, once the person went there, the page of a figure, with an engine that has said this. */
async function page(
  figures: object[] = [AGES],
  { store = new StandInStore(), isAt = figures.length > 0 } = {},
) {
  const one = engine();
  const files = filing();
  const open = project();
  const disk = new Map<string, string>([["figures/ages.svg", "<svg/>"]]);
  const picture = vi.fn(async (_: string, file: string) => {
    const held = disk.get(file);
    if (held === undefined) throw { code: "not-read", quoted: "The file is not there." };
    return new TextEncoder().encode(held).buffer as ArrayBuffer;
  });
  const papers = new FiguresOfPapers(one.turns, { text: files.text, picture, store });
  const its = papers.of(ROOT);
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  const text = { subscribe: () => () => {}, unsaved: [] as string[] };
  const given = { figures: its, project: open, documents, text };
  const view = render(<Host {...given} />);
  const user = userEvent.setup();
  const tells = (...now: object[]) => act(() => one.ends(says(...now)));
  const press = async (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const changes = async (...now: object[]) => {
    await act(() => open.becomes({ changes: open.state.changes + 1 }));
    await tells(...now);
  };
  /** The window has drawn what it was given last. */
  const draws = async () => {
    await act(settled);
    fireEvent.load(screen.getByRole("img"));
  };
  await tells(...figures);
  const page = { ...one, files, disk, picture, its, papers, documents, text, view, user };
  const acts = { tells, press, changes, draws, open, store };
  if (!isAt) return { ...page, ...acts };
  await press(/^Look at it: ages/);
  await tells(...figures);
  return { ...page, ...acts };
}

const question = (asks: string) => within(screen.getByRole("group", { name: asks }));
/** They answer all of it. */
async function fills(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Who looks"), "Ada Example");
  await user.click(question(VALUES).getByRole("radio", { name: "Yes" }));
  await user.type(question(VALUES).getByLabelText("What you saw"), "63.4");
  await user.click(question(READABLE).getByRole("radio", { name: "No" }));
  await user.type(question(READABLE).getByLabelText("What you saw"), "too light");
  await user.click(screen.getByRole("radio", { name: "Something has to be put right first" }));
}
const FINISH = "I have finished";
const YES = "Yes, file it";
const ITS = reading({
  ...{ by: "Ada Example", verdict: "concerns" },
  checks: [
    { id: QUESTIONS[0]?.id, ok: true, note: "63.4" },
    { id: QUESTIONS[1]?.id, ok: false, note: "too light" },
  ],
});
const items = (name: string) => within(screen.getByRole("list", { name })).getAllByRole("listitem");

test("the line has each figure, whether somebody looked, who and when", async () => {
  const both = [
    AGES,
    FLOW,
    looked("map", {
      raised: [{ severity: "fail", message: "No scale.", where: null, answer: null }],
    }),
    figure("sizes", { state: "stale", reading: reading(), supplementary: true }),
  ];
  const { tells, press } = await page(both, { isAt: false });
  const line = screen.getByRole("region", { name: "The figures" });
  expect(within(line).getAllByRole("status")[0]).toHaveTextContent(
    "Not done 3 figures still have to be looked at, or put right. The paper has 4 in all.",
  );
  expect(items("The figures of the paper").map((one) => one.textContent)).toEqual([
    "figures/ages.svg Nobody has lookedLook at it",
    "figures/flow.svg Looked atLooked at last on 2027-01-01 by: Bo SampleLook at it",
    "figures/map.svg To put rightLooked at last on 2027-01-01 by: Bo SampleLook at it",
    "figures/sizes.svg Drawn again since In the supplementLooked at last on 2027-01-01 by: Bo SampleLook at it",
  ]);
  await press("Look again where they stand");
  expect(screen.getByText("The app is reading where the figures stand.")).toBeInTheDocument();
  await tells(FLOW);
  expect(within(line).getAllByRole("status")[0]).toHaveTextContent(
    "Done Somebody has looked at each figure as it is now, and nothing they said stops the paper.",
  );
});

test("where the engine cannot say where they stand, that is said with its words", async () => {
  const { ends } = await page([], { isAt: false });
  expect(screen.getByText("The engine finds no figure in the paper.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Look again where they stand" }));
  await act(() => ends(done(null, 2), "main.md cannot be read"));
  expect(screen.getByText("main.md cannot be read")).toBeInTheDocument();
  expect(screen.getByText("Not known")).toBeInTheDocument();
});

test("two pictures of one name cannot be told apart, and none of them is looked at", async () => {
  await page([figure("a", { file: "away.png" }), figure("b", { file: "away.png" })], {
    isAt: false,
  });
  expect(screen.getAllByText(/^Two pictures of the paper have this name/)).toHaveLength(2);
  expect(screen.queryByRole("button", { name: /^Look at it/ })).toBeNull();
});

test("the page has the picture, its caption, its text for blind readers, and who looked", async () => {
  const raised = [
    {
      severity: "warn",
      message: "The label is cut.",
      where: "at the right",
      answer: "It is whole now.",
    },
  ];
  const before = reading({
    ...{ by: "Cy Case", on: "2026-12-30", verdict: "concerns" },
    checks: [{ id: "old-question", ok: false, note: "no" }],
  });
  const other = { file: "review/figures/ages.1.yaml", reading: null };
  const { draws, picture } = await page([
    looked(
      "ages",
      { raised },
      {
        alt: "Ages from 20 to 90.",
        earlier: [{ file: "review/figures/ages.2.yaml", reading: before }, other],
        findings: [
          finding("figure-review-finding", "said already"),
          finding("figure-new-rule", "one that this app does not know"),
        ],
      },
    ),
  ]);
  await draws();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Look at a figure");
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  expect(picture).toHaveBeenCalledWith(ROOT, "figures/ages.svg");
  expect(drawn.made.at(-1)?.type).toBe("image/svg+xml");
  expect(screen.getByRole("img", { name: "The picture of ages.svg" })).toBeInTheDocument();
  expect(screen.getByText("The ages of people who do not exist.")).toBeInTheDocument();
  expect(screen.getByText("Ages from 20 to 90.")).toBeInTheDocument();
  const who = within(screen.getByRole("region", { name: "Who looked at it" }));
  expect(who.getByText("Bo Sample")).toBeInTheDocument();
  expect(who.getByText("It is whole now.")).toBeInTheDocument();
  expect(who.getByText(`seen for ${QUESTIONS[0]?.id}`)).toBeInTheDocument();
  // The one before had something against the same picture, which the last one does not take back.
  expect(who.getByText(/^An earlier reading of this same picture/)).toBeInTheDocument();
  expect(who.getByText("2 earlier readings").closest("details")).toHaveAttribute("open");
  expect(who.getByText("old-question")).toBeInTheDocument();
  expect(who.getByText("review/figures/ages.1.yaml")).toBeInTheDocument();
  expect(screen.queryByText("said already")).toBeNull();
  expect(screen.getByText("one that this app does not know")).toBeInTheDocument();
  // Somebody has looked at it as it is: another look is for the person to ask for.
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Look at it myself" }));
  expect(screen.getByLabelText("Who looks")).toHaveValue("");
});

test("nobody is asked anything before the picture is there, and nothing is filled in", async () => {
  const { draws } = await page();
  expect(screen.getByText("Nobody has looked at it yet.")).toBeInTheDocument();
  expect(
    screen.getByText("It has none, so a blind reader learns nothing of this figure."),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  expect(screen.getByText(/^The questions come once/)).toBeInTheDocument();
  await draws();
  expect(screen.getByLabelText("Who looks")).toHaveValue("");
  for (const one of screen.getAllByRole("radio")) expect(one).not.toBeChecked();
  for (const one of screen.getAllByLabelText("What you saw")) expect(one).toHaveValue("");
});

test("what is missing is marked, and nothing is asked of the engine", async () => {
  const { draws, press, files } = await page();
  await draws();
  await press("Raise something");
  expect(screen.getAllByRole("radio", { name: "Must be put right" })[0]).toHaveFocus();
  await press(FINISH);
  expect(screen.getByText("Something is missing. It is marked above.")).toBeInTheDocument();
  // Who, two questions with their words, one thing raised with its words, and the verdict.
  expect(screen.getAllByText("This is needed.")).toHaveLength(8);
  expect(files.asked).toEqual([]);
  await press("Take this out: number 1");
  expect(screen.getAllByText("This is needed.")).toHaveLength(6);
});

test("what would be filed is shown first, and it is filed on the yes", async () => {
  const { draws, press, files, user, tells, changes, disk } = await page([
    figure("ages", { state: "stale", reading: reading({ content_sha256: SECOND }) }),
  ]);
  await draws();
  await fills(user);
  await press("Raise something");
  const raised = within(screen.getByRole("group", { name: "What you raise, number 1" }));
  await user.click(raised.getByRole("radio", { name: "To look at" }));
  await user.type(raised.getByLabelText("What it is"), "The label is cut.");
  await user.type(raised.getByLabelText("Where in the picture"), "right");
  await press(FINISH);
  await act(() => files.gives("review/figures/ages.1.yaml"));
  const ask = screen.getByRole("group", { name: "File what you saw?" });
  expect(ask).toHaveFocus();
  expect(ask).toHaveTextContent("It is filed under this name: Ada Example");
  expect(ask).toHaveTextContent("In the file: figures/ages.review.yaml");
  expect(ask).toHaveTextContent(
    "The reading that is there now is kept in: review/figures/ages.1.yaml",
  );
  expect(ask).toHaveTextContent("You answered no to 1 question.");
  expect(ask).toHaveTextContent("the paper cannot go to a journal until the figure is put right");
  expect(files.asked.map(({ look }) => look)).toEqual([true]);
  await press(YES);
  await tells(figure("ages", { state: "stale", reading: reading({ content_sha256: SECOND }) }));
  expect(files.asked.map(({ look }) => look)).toEqual([true, false]);
  expect(files.asked[1]?.reading.findings).toEqual([
    { severity: "warn", message: "The label is cut.", where: "right" },
  ]);
  await act(() => files.gives("review/figures/ages.1.yaml"));
  // What the engine said of who looked is from before theirs, until it has read the record again.
  expect(screen.queryByText(/^The figure was drawn again after this/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Look at it myself" })).toBeNull();
  await tells(looked("ages", ITS, { state: "concerns" }));
  expect(screen.getByRole("button", { name: "Look at it myself" })).toBeInTheDocument();
  const filed = screen.getByText("What you saw is filed in:").parentElement;
  expect(filed).toHaveTextContent("The reading that was there before is kept in:");
  expect(filed).toHaveFocus();
  expect(screen.getByText("Ada Example")).toBeInTheDocument();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  // Drawn once more while they are there, it is asked again, and theirs is the reading of another picture.
  disk.set("figures/ages.svg", "<svg>3</svg>");
  await changes(looked("ages", ITS, { state: "stale", content_sha256: SECOND }));
  await draws();
  expect(screen.getByText(/^The figure was drawn again after this/)).toBeInTheDocument();
  expect(screen.queryByText("What you saw is filed in:")).toBeNull();
  expect(screen.getByLabelText("Who looks")).toHaveValue("Ada Example");
  expect(question(VALUES).getByLabelText("What you saw")).toHaveValue("");
});

test("who comes while the engine reads at their own press is told why they cannot finish yet", async () => {
  const { jobs, draws, press, tells } = await page([AGES], { isAt: false });
  await press("Look again where they stand");
  const own = jobs.at(-1);
  await press(/^Look at it: ages/);
  await draws();
  expect(screen.getByText("The app is reading where the figures stand.")).toBeInTheDocument();
  await press(FINISH);
  expect(screen.queryByText(/^Something is missing/)).toBeNull();
  await act(async () => {
    own?.end(says(AGES));
    await settled();
  });
  await tells(AGES);
  await draws();
  expect(screen.queryByText("The app is reading where the figures stand.")).toBeNull();
  await press(FINISH);
  expect(screen.getByText(/^Something is missing/)).toBeInTheDocument();
});

test("a no to the question files nothing, and leads back to the form", async () => {
  const { draws, press, files, user } = await page();
  await draws();
  await fills(user);
  await press(FINISH);
  await act(() => files.gives());
  await press("No, not yet");
  expect(screen.queryByRole("group", { name: "File what you saw?" })).toBeNull();
  expect(screen.getByRole("button", { name: FINISH })).toHaveFocus();
  expect(files.asked.map(({ look }) => look)).toEqual([true]);
  expect(question(VALUES).getByLabelText("What you saw")).toHaveValue("63.4");
});

test("where the figure was drawn again as they say yes, nothing is filed and the new one is shown", async () => {
  const { draws, press, files, user, tells, disk } = await page();
  await draws();
  await fills(user);
  await press(FINISH);
  await act(() => files.gives());
  await press(YES);
  disk.set("figures/ages.svg", "<svg>2</svg>");
  await tells(figure("ages", { content_sha256: SECOND }));
  expect(files.asked).toHaveLength(1);
  expect(
    screen.getByText(/^Nothing was filed. The figure, its caption or its record/),
  ).toBeInTheDocument();
  expect(screen.getByText(/^The figure was drawn again since you began/)).toBeInTheDocument();
  expect(question(VALUES).getByRole("radio", { name: "Yes" })).not.toBeChecked();
  expect(question(VALUES).getByLabelText("What you saw")).toHaveValue("63.4");
  // They cannot finish before the new one is before them.
  expect(screen.getByText(/^The picture is not the one that you were shown/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: FINISH })).toHaveAttribute("aria-disabled", "true");
  await draws();
  expect(await drawn.made.at(-1)?.text()).toBe("<svg>2</svg>");
  expect(screen.getByRole("button", { name: FINISH })).toHaveAttribute("aria-disabled", "false");
});

test("the same picture is not drawn anew each time the engine is asked", async () => {
  const { draws, changes } = await page();
  await draws();
  const many = drawn.made.length;
  // Another of its files changed: its digest is another, and what the window draws is the same.
  await changes(figure("ages", { content_sha256: SECOND }));
  await act(settled);
  expect(drawn.made).toHaveLength(many);
  expect(screen.getByRole("button", { name: FINISH })).toHaveAttribute("aria-disabled", "false");
});

test("a picture that is drawn too late is not taken for the one that took its place", async () => {
  const { changes, disk } = await page();
  await act(settled);
  const late = screen.getByRole("img");
  disk.set("figures/ages.svg", "<svg>2</svg>");
  await changes(figure("ages", { content_sha256: SECOND }));
  await act(settled);
  fireEvent.load(late);
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  fireEvent.load(screen.getByRole("img"));
  expect(screen.getByLabelText("Who looks")).toBeInTheDocument();
});

test("of a picture that the window cannot draw, the questions come once it was opened", async () => {
  const files = ["figures/ages.pdf"];
  const { press, documents, picture } = await page([
    figure("ages", { file: "figures/ages.pdf", files }),
  ]);
  expect(screen.getByText(/^The app cannot show a picture of this kind/)).toBeInTheDocument();
  expect(picture).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  // Where it is in its folder is no look at it, since the app can open it.
  await press("Show ages.pdf in its folder");
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  await press("Open ages.pdf");
  expect(documents.open).toHaveBeenCalledWith(inFolder(ROOT, "figures/ages.pdf"));
  expect(screen.getByLabelText("Who looks")).toBeInTheDocument();
});

test("one that the app opens in no program is opened from its folder", async () => {
  const { press } = await page([
    figure("ages", { file: "figures/ages.eps", files: ["figures/ages.eps"] }),
  ]);
  expect(screen.queryByRole("button", { name: "Open ages.eps" })).toBeNull();
  await press("Show ages.eps in its folder");
  expect(screen.getByLabelText("Who looks")).toBeInTheDocument();
});

test("one that could not be opened was not looked at", async () => {
  const { press, documents } = await page([
    figure("ages", { file: "figures/ages.pdf", files: ["figures/ages.pdf"] }),
  ]);
  documents.open.mockRejectedValueOnce({ code: "not-opened", quoted: "No program opens it." });
  await press("Open ages.pdf");
  expect(screen.getByText("No program opens it.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
});

test("one that is no picture after all is said to be that", async () => {
  await page();
  await act(settled);
  fireEvent.error(screen.getByRole("img"));
  expect(screen.getByText(/^The app could not draw this file/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
});

test("one that cannot be read is said to be that, with what Windows said", async () => {
  await page([figure("ages", { file: "ages.png", files: ["ages.png"] })]);
  await act(settled);
  expect(screen.getByText("The file is not there.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
});

const BESIDE = { file: "ages.png", files: ["ages.png"] };
const OUTSIDE = /^The text takes this picture from outside the paper’s folder/;

test("one that lies beside the paper is looked at as any other", async () => {
  const { disk, changes, draws } = await page([figure("ages", BESIDE)]);
  disk.set("ages.png", "a picture");
  await changes(figure("ages", { ...BESIDE, content_sha256: SECOND }));
  await draws();
  expect(screen.queryByText(OUTSIDE)).toBeNull();
  expect(screen.getByLabelText("Who looks")).toBeInTheDocument();
});

test("one that is outside the paper's folder is not looked at, and what to do is said", async () => {
  const { picture } = await page([figure("ages", { ...BESIDE, outside: true })], { isAt: false });
  expect(screen.getByText(OUTSIDE)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Look at it/ })).toBeNull();
  expect(picture).not.toHaveBeenCalled();
});

test("nor is it where the page is open as it comes to be that", async () => {
  const { disk, picture, changes, draws } = await page();
  await draws();
  expect(screen.getByLabelText("Who looks")).toBeInTheDocument();
  // Another picture of that name is in the folder.
  disk.set("figures/ages.svg", "another");
  picture.mockClear();
  await changes(figure("ages", { outside: true, content_sha256: SECOND }));
  await act(settled);
  expect(screen.getByText(OUTSIDE)).toBeInTheDocument();
  expect(picture).not.toHaveBeenCalled();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryByLabelText("Who looks")).toBeNull();
  expect(screen.queryByRole("button", { name: /^(Open|Show)/ })).toBeNull();
});

test.each([
  ["held", -32004, "Nothing was filed, since the file could not be written. a fault"],
  ["refused", -32602, "Nothing was filed. a fault"],
])("why it was not filed is said: %s", async (_, code, words) => {
  const { draws, press, files, user, tells } = await page();
  await draws();
  await fills(user);
  await press(FINISH);
  await act(() => files.gives());
  await press(YES);
  await tells(AGES);
  await act(() => files.refuses(code, "a fault"));
  await tells(AGES);
  expect(screen.getByText(/^Nothing was filed/).closest("[role=alert]")).toHaveTextContent(words);
  expect(screen.getByLabelText("Who looks")).toHaveValue("Ada Example");
});

test("that it is not known whether it was filed is said", async () => {
  const { draws, press, files, user, tells, ends } = await page();
  await draws();
  await fills(user);
  await press(FINISH);
  await act(() => files.gives());
  await press(YES);
  await tells(AGES);
  await act(() => files.answers({ kind: "lost" }));
  await act(() => ends({ kind: "lost" }));
  expect(screen.getByText(/^The app cannot tell whether it was filed/)).toBeInTheDocument();
});

test("text that is not saved is said to be that, beside the caption", async () => {
  const app = await page([AGES], { isAt: false });
  app.text.unsaved = ["manuscript/main.md"];
  await app.press(/^Look at it: ages/);
  await app.tells(AGES);
  expect(screen.getByText(/The caption here is as it is saved/)).toBeInTheDocument();
});

test("what was begun is on the line, and can be thrown away, also of a figure that is gone", async () => {
  const { draws, user, press, tells, changes, store, papers } = await page();
  await draws();
  await fills(user);
  await press("Back to “Send it”");
  await tells(AGES);
  expect(screen.getByText("You began to look at it, and have not finished.")).toBeInTheDocument();
  await changes(FLOW);
  expect(
    screen.getByText(/^This figure is no longer in the paper/).parentElement,
  ).toHaveTextContent("63.4too light");
  await press("Throw away what I wrote: figures/ages.svg");
  await press("Yes, throw it away");
  expect(screen.queryByText(/^This figure is no longer in the paper/)).toBeNull();
  await papers.keepNow();
  expect(store.kept.size).toBe(0);
});

test("who is at a figure that leaves the paper is told", async () => {
  const { changes, draws } = await page();
  await draws();
  await changes(FLOW);
  expect(screen.getByText(/^This figure is no longer in the paper/)).toBeInTheDocument();
  expect(screen.queryByRole("img")).toBeNull();
});

test("the form is emptied on a yes alone", async () => {
  const { draws, user, press } = await page();
  await draws();
  await fills(user);
  await press("Throw away what I wrote");
  expect(question(VALUES).getByLabelText("What you saw")).toHaveValue("63.4");
  await press("Yes, throw it away");
  expect(question(VALUES).getByLabelText("What you saw")).toHaveValue("");
  expect(question(VALUES).getByRole("radio", { name: "Yes" })).not.toBeChecked();
});

test("what could not be kept on this computer is said on both pages", async () => {
  const store = new StandInStore();
  const { draws, user, press, tells, papers } = await page([AGES], { store });
  await draws();
  store.says = "The disk is full.";
  await fills(user);
  await act(() => papers.keepNow());
  expect(screen.getByText("The disk is full.")).toBeInTheDocument();
  await press("Back to “Send it”");
  await tells(AGES);
  expect(screen.getByText("The disk is full.")).toBeInTheDocument();
});

test("all of it can be translated, and read by everyone", async () => {
  await i18n.changeLanguage(INVENTED);
  const app = await page([AGES, FLOW], { isAt: false });
  expect(notTranslated(app.view.container)).toEqual([]);
  await app.user.click(screen.getAllByRole("button", { name: /ages/ })[0] as HTMLElement);
  await app.tells(AGES, FLOW);
  await app.draws();
  await app.user.click(screen.getByRole("button", { name: /Raise something/ }));
  await app.user.click(screen.getByRole("button", { name: /I have finished/ }));
  expect(notTranslated(app.view.container)).toEqual([]);
  const { violations } = await axe.run(app.view.container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
});

test("it is the first line of the page, where the engine has it, and leads to the figure and back", async () => {
  const commands = [
    ...CAPABLE.commands.filter(({ name }: { name: string }) => name !== "review"),
    REVIEWS,
  ];
  const app = await ready({
    document: { ...CAPABLE, commands },
    picture: async () => new TextEncoder().encode("<svg/>").buffer as ArrayBuffer,
  });
  await app.press("Send it");
  await app.ends("review", told(AGES));
  const lines = screen.getByRole("list", { name: "What there is to do, from top to bottom" });
  expect(within(lines).getAllByRole("heading", { level: 2 })[0]).toHaveTextContent("The figures");
  await app.press("Look at it: ages.svg");
  await app.ends("review", told(AGES));
  await waitFor(() => expect(screen.getByRole("img")).toBeInTheDocument());
  await app.press("Back to “Send it”");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Send it");
});
