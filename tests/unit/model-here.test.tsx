// One reading of somebody else's paper by a model that runs on this computer: nothing is read before the
// person says that the journal allows it, and what the model said is known as a model's.

import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import {
  FOLDER,
  FOUND,
  going,
  kept,
  label,
  MADE,
  put,
  REVISED,
  type Ready,
  reviewing,
  run,
  WITH_PROJECTS,
  words,
} from "../support/audit-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { came, MODELS, READS, reading, shownTo, told } from "../support/model-here.ts";

const NEITHER = { json: null, exit: 2 };
const button = (key: string) => screen.getByRole("button", { name: words(key) });
const title = words("audit.model.title");
const section = () => within(screen.getByRole("region", { name: title }));
const dialog = () => screen.queryByRole("alertdialog");
const values = (app: Ready, at: number) => app.folders()[at].params.values;
const LOOKS = { verb: "read", folder: FOLDER, dry_run: true, json: true };
/** What the engine writes beside its answer to what it was asked last. */
const writes = (app: Ready, text: string) =>
  app.says({
    method: "job/output",
    params: { id: app.folders().at(-1).id, stream: "stderr", text },
  });
const lastId = (app: Ready) => app.folders().at(-1).id;
const stopped = (app: Ready) =>
  app.says({ id: lastId(app), error: { code: -32800, message: "cancelled" } });

/** The page once the models of this computer are known. */
async function looked(models = MODELS, folder = kept(MADE), document?: unknown) {
  const app = await reviewing(folder, document);
  await app.press(words("audit.model.look"));
  await app.tells(2, models);
  return app;
}
const choose = (app: Ready, name = READS) =>
  app.user.click(screen.getByRole("radio", { name: new RegExp(name) }));

/** The question whether the journal allows it. */
async function asked(shown = shownTo(), folder = kept(MADE), document?: unknown) {
  const app = await looked(MODELS, folder, document);
  await choose(app);
  await app.press(words("audit.model.go_on"));
  await app.tells(3, shown);
  await screen.findByRole("alertdialog");
  return app;
}

/** The page while the model reads. */
async function begun(folder = kept(MADE), document?: unknown) {
  const app = await asked(shownTo(), folder, document);
  await app.press(words("audit.model.ask.yes"));
  await waitFor(() => expect(app.folders()).toHaveLength(4));
  return app;
}

/** The page once it has ended so, with the readings that the folder then has. */
async function ended(json = came(), exit = 0, readings = ["readings/1.json"]) {
  const app = await begun();
  await app.tells(4, json, exit);
  await app.tells(5, kept({ readings }));
  return app;
}

const SCREENS: Record<string, () => Promise<unknown>> = {
  "before anything is asked": () => reviewing(),
  "while Ollama is asked": async () => {
    const app = await reviewing();
    await app.press(words("audit.model.look"));
  },
  "the models of this computer": () => looked(),
  "a choice that is missing": async () => {
    const app = await looked(MODELS, REVISED);
    await put(app, "audit.model.minutes", "soon");
    await app.press(words("audit.model.go_on"));
  },
  "an Ollama that is off": () => looked(told({ ollama: null, silent: "Ollama did not answer" })),
  "an Ollama with no model": () => looked(told()),
  "an Ollama with none that can be used": () =>
    looked(told({ models: MODELS.models.filter(({ why }) => why !== null) })),
  "the question whether the journal allows it": () =>
    asked(
      shownTo(READS, {
        ...{ not_read: ["version-1/data.xlsx"], notes: ["No figure is read."] },
        to_a_model: 2,
      }),
    ),
  "a model that reads": () => begun(),
  "a reading that waits for an agent": async () => {
    const app = await begun();
    await app.says({ method: "job/waiting", params: { id: lastId(app), command: "audit" } });
  },
  "what a model said": () =>
    ended(came({ to_a_model: 1, not_read: ["version-1/data.xlsx"] }, { newest: 2 })),
  "what a model said of several files": () => {
    const files = [...reading().files, { path: "version-1/s1.docx", sha256: "c".repeat(64) }];
    return ended(came({ files, version: null }));
  },
  "a model that said nothing of use": () =>
    ended(came({ points: [], apart: [], summary_apart: "verdict" })),
  "a reading that was not kept": () =>
    ended(came({}, { kept: null, failed: { why: "not-kept", said: "the disk is full" } }), 1, []),
  "a model that gave nothing": () =>
    ended(shownTo(READS, { failed: { why: "timeout", said: "it did not answer" } }), 1, []),
  "a reading that was stopped": async () => {
    const app = await begun();
    await app.press(words("audit.model.stop"));
    await stopped(app);
    await app.tells(5, kept());
  },
  "a paper that was not read": async () => {
    const app = await looked();
    await choose(app);
    await app.press(words("audit.model.go_on"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    await writes(app, "the paper is too long for it\n");
    await app.ends(NEITHER);
  },
  "the question whether a paper goes that a model read": async () => {
    const app = await reviewing(kept({ readings: ["readings/1.json"] }));
    await app.press(words("audit.held.sent"));
    await app.tells(2, going());
    await screen.findByRole("alertdialog");
  },
  "another paper that was not opened": async () => {
    const app = await begun();
    await act(async () => void (await app.audit.theirs.open("C:/reviews/Review B")));
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(SCREENS))("%s", (_, reach) => {
  test("is drawn, and a screen reader can use it", async () => {
    await reach();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is neither in the catalogue nor marked", async () => {
    i18n.addResourceBundle(INVENTED, "app", {}, true, false);
    await i18n.changeLanguage(INVENTED);
    await reach();
    expect(notTranslated(document.body)).toEqual([]);
  });
});

describe("which model reads it", () => {
  test("is asked only once the person wants to know, and none is chosen for them", async () => {
    const app = await reviewing();
    expect(app.folders()).toHaveLength(1);
    await app.press(words("audit.model.look"));
    await waitFor(() => expect(app.folders()).toHaveLength(2));
    expect(values(app, 1)).toEqual(LOOKS);
    await app.tells(2, MODELS);
    const radios = section().getAllByRole("radio");
    expect(radios.map((one) => (one as HTMLInputElement).value)).toEqual([READS, "another:8b"]);
    for (const one of radios) expect(one).not.toBeChecked();
  });

  test("can be none that Ollama passes on, and the page says why each cannot", async () => {
    await looked();
    const others = within(screen.getByRole("list", { name: words("audit.model.not_used") }));
    const [far, silent] = others.getAllByRole("listitem");
    expect(far).toHaveTextContent(/^far:cloud *Ollama passes it on to ollama\.com$/);
    expect(silent).toHaveTextContent(/^no-words:1b *it writes no text$/);
    expect(screen.queryByRole("radio", { name: /far:cloud/ })).toBeNull();
  });

  test("is not for the app to say: with none chosen nothing goes on", async () => {
    const app = await looked();
    await app.press(words("audit.model.go_on"));
    expect(section().getByText(words("audit.model.choose"))).toBeInTheDocument();
    expect(app.folders()).toHaveLength(2);
  });

  test.each([
    ["an Ollama that is off", "Ollama did not answer"],
    ["an Ollama with no model", words("audit.model.empty")],
    ["an Ollama with none that can be used", words("audit.model.not_used")],
  ])("is none with %s, and it can be looked for again", async (name, says) => {
    await SCREENS[name]?.();
    expect(section().getByText(says)).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: new RegExp(READS) })).toBeNull();
    expect(screen.queryByRole("button", { name: words("audit.model.go_on") })).toBeNull();
    expect(button("audit.model.look_again")).toBeInTheDocument();
  });

  test("cannot be changed while the app asks about the one that was chosen", async () => {
    const files = ["version-1/theirs.docx", "version-1/s1.docx"];
    const app = await looked(MODELS, kept({ versions: [{ files }] }));
    await choose(app);
    await app.press(words("audit.model.go_on"));
    await waitFor(() => expect(app.folders()).toHaveLength(3));
    expect(values(app, 2)).toEqual({ ...LOOKS, model: READS });
    await choose(app, "another:8b");
    expect(screen.getByRole("radio", { name: new RegExp(READS) })).toBeChecked();
    const alone = screen.getByRole("switch", { name: words("audit.model.alone") });
    await app.user.click(alone);
    expect(alone).not.toBeChecked();
  });
});

describe("before it reads", () => {
  test("the person sees what would be read, and says whether the journal allows it", async () => {
    const shown = { not_read: ["version-1/data.xlsx"], notes: ["No figure is read."] };
    const app = await asked(shownTo(READS, { ...shown, to_a_model: 2 }));
    const question = dialog();
    expect(question).toHaveAccessibleName(words("audit.model.ask.title", { model: READS }));
    for (const one of [
      words("audit.model.ask.journal"),
      words("audit.model.ask.mac"),
      words("audit.model.ask.told", { count: 2 }),
      ...["version-1\\theirs.docx", "version-1\\data.xlsx", "No figure is read.", "4,210", "60"],
    ]) {
      expect(question).toHaveTextContent(one);
    }
    // Nothing is ticked already, and a key that is pressed too soon is no yes.
    expect(question?.querySelector("input")).toBeNull();
    expect(button("audit.model.ask.no")).toHaveFocus();
    expect(app.folders()).toHaveLength(3);
  });

  test("a no reads nothing, and is asked again the next time", async () => {
    const app = await asked();
    await app.press(words("audit.model.ask.no"));
    expect(dialog()).toBeNull();
    await app.press(words("audit.model.go_on"));
    await app.tells(4, shownTo());
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    for (const one of app.folders()) expect(one.params.values).not.toHaveProperty("agreed");
  });

  test("a yes is to what was shown, and has it read once", async () => {
    const app = await begun();
    expect(values(app, 3)).toEqual({
      ...{ verb: "read", folder: FOLDER, model: READS, minutes: 60, json: true },
      agreed: "0123456789abcdef",
    });
    expect(screen.getByRole("region", { name: title })).toHaveFocus();
  });

  test("the time it may take is the person's, and is in the question", async () => {
    const app = await looked();
    await choose(app);
    await put(app, "audit.model.minutes", "soon");
    await app.press(words("audit.model.go_on"));
    expect(app.folders()).toHaveLength(2);
    expect(section().getByText(words("wrong.from_to", { least: 1, most: 300 }))).toBeVisible();
    await put(app, "audit.model.minutes", "90");
    await app.press(words("audit.model.go_on"));
    await app.tells(3, shownTo());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("90");
    await app.press(words("audit.model.ask.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(4));
    expect(values(app, 3)).toMatchObject({ minutes: 90 });
  });

  test("the paper's own file can be read without what came with it", async () => {
    const files = ["version-1/theirs.docx", "version-1/s1.docx"];
    const app = await looked(MODELS, kept({ versions: [{ files }] }));
    await choose(app);
    await app.user.click(screen.getByRole("switch", { name: words("audit.model.alone") }));
    await app.press(words("audit.model.go_on"));
    await app.tells(3, shownTo());
    const file = ["C:\\reviews\\Review A\\version-1\\theirs.docx"];
    expect(values(app, 2)).toEqual({ ...LOOKS, model: READS, file });
    await app.press(words("audit.model.ask.yes"));
    await waitFor(() => expect(app.folders()).toHaveLength(4));
    expect(values(app, 3)).toMatchObject({ file, agreed: "0123456789abcdef" });
  });

  test("a paper that came alone has no such choice", async () => {
    await looked();
    expect(screen.queryByRole("switch", { name: words("audit.model.alone") })).toBeNull();
  });

  test("a paper too long for it is refused in the engine's words, and nothing is asked", async () => {
    await SCREENS["a paper that was not read"]?.();
    const why = section().getByText(/too long for it/);
    expect(why).toHaveAttribute("data-from", "engine");
    expect(screen.getByRole("alert")).toHaveTextContent(words("audit.model.nothing_read"));
    expect(dialog()).toBeNull();
  });
});

describe("while it reads", () => {
  test("the page says since when, and nothing else of the paper can begin", async () => {
    vi.setSystemTime(new Date(2027, 0, 2, 17, 40));
    try {
      const app = await begun();
      const time = new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(new Date());
      const says = words("audit.model.reading", { model: READS });
      expect(section().getByText(new RegExp(says))).toHaveTextContent(time);
      for (const key of ["audit.held.sent", "audit.held.leave", "audit.run", "audit.add.run"]) {
        expect(screen.getByText(words(key), { selector: "button" })).toHaveAttribute(
          "aria-disabled",
          "true",
        );
        await app.user.click(screen.getByText(words(key), { selector: "button" }));
      }
      expect(app.folders()).toHaveLength(4);
      expect(app.runs()).toEqual([]);
      expect(screen.getByText(words("audit.model.at_work"))).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a paper of the person's own is opened and checked, and the model reads on", async () => {
    const app = await begun(undefined, WITH_PROJECTS);
    await app.press(words("project.title"));
    await app.press(/^Choose a folder/);
    await app.press(words("project.open"));
    await waitFor(() => expect(app.runs()).toHaveLength(1));
    expect(app.runs()[0].params).toMatchObject({ command: "next", folder: "C:/papers/results" });
    const sent = app.shell.latest.sent.map((one) => JSON.parse(one).method);
    expect(sent).not.toContain("$/cancelRequest");
    await app.press(words("audit.title"));
    expect(button("audit.model.stop")).toBeInTheDocument();
  });

  test("another paper is not opened, and the page says so until something else is done", async () => {
    await SCREENS["another paper that was not opened"]?.();
    const note = screen.getByText(new RegExp(words("audit.keep.put_off")));
    expect(note).toHaveTextContent("C:\\reviews\\Review B");
    expect(screen.getByText("C:\\reviews\\Review A")).toBeInTheDocument();
  });

  test("a paper dropped on the window is not taken for a file of this one", async () => {
    const app = await begun();
    const audit = app.audit;
    const command = { name: "audit" } as Parameters<typeof audit.take>[0];
    act(() => audit.take(command, { paper: "C:/papers/mine.docx", outputs: [] }));
    expect(screen.getByText(new RegExp(words("audit.keep.put_off")))).toHaveTextContent(
      "C:\\papers\\mine.docx",
    );
    expect(audit.desk.of(command).entries.paper ?? []).toEqual([]);
  });

  test("it is stopped at once, and the page says that nothing was kept", async () => {
    const app = await begun();
    await app.press(words("audit.model.stop"));
    const last = JSON.parse(app.shell.latest.sent.at(-1) as string);
    expect(last).toMatchObject({ method: "$/cancelRequest", params: { id: lastId(app) } });
    await stopped(app);
    await app.tells(5, kept());
    expect(section().getByRole("status")).toHaveTextContent(words("audit.model.stopped"));
    expect(section().getByRole("status")).toHaveTextContent(words("audit.model.none_kept"));
    expect(screen.getByRole("region", { name: title })).toHaveFocus();
    expect(button("audit.held.leave")).toHaveAttribute("aria-disabled", "false");
  });

  test("that it had ended before it was stopped is said, and not that nothing is kept", async () => {
    const app = await begun();
    await app.press(words("audit.model.stop"));
    await stopped(app);
    await app.tells(5, kept({ readings: ["readings/1.json"] }));
    expect(section().getByRole("status")).toHaveTextContent(words("audit.model.was_kept"));
    expect(section().getByRole("status")).not.toHaveTextContent(words("audit.model.none_kept"));
  });

  test("where the folder cannot be looked at then, the page says that it cannot tell", async () => {
    const app = await begun();
    await app.says({ id: lastId(app), error: { code: -32603, message: "no memory" } });
    await waitFor(() => expect(app.folders()).toHaveLength(5));
    await app.ends(NEITHER);
    expect(screen.getByText(words("audit.model.not_known"))).toBeInTheDocument();
  });

  test("what changed since the question has nothing read, and the yes is used up", async () => {
    const app = await begun();
    await writes(app, "this is not what was shown\n");
    await app.ends(NEITHER);
    await app.tells(5, kept());
    expect(screen.getByRole("alert")).toHaveTextContent(words("audit.model.nothing_read"));
    expect(section().getByText(/not what was shown/)).toBeInTheDocument();
    // The model is chosen anew, and the journal asked about anew.
    expect(section().queryAllByRole("radio")).toEqual([]);
    expect(button("audit.model.look")).toBeInTheDocument();
  });
});

describe("what it said", () => {
  const says = (text: string) => section().getByText(text);

  test("is a model's, by section, and none of it is drawn as a finding", async () => {
    await ended();
    expect(section().getByRole("heading", { level: 3 })).toHaveTextContent(READS);
    expect(says(words("audit.model.often_wrong"))).toBeInTheDocument();
    const headings = section()
      .getAllByRole("heading", { level: 4 })
      .map((one) => one.textContent);
    expect(headings).toEqual([
      words("audit.model.claims"),
      "Results",
      words("audit.model.nowhere"),
    ]);
    for (const one of [
      ...["The treatment prevents falls.", "No group got nothing.", "45 of 120 people fell"],
      "It says too much.",
    ]) {
      expect(says(one)).toHaveAttribute("data-from", "model");
    }
    const points = screen.getByRole("list", { name: "Results" });
    expect(within(points).getAllByRole("listitem")).toHaveLength(2);
    expect(points.querySelector("[data-severity]")).toBeNull();
    expect(says(words("audit.model.kept"))).toBeInTheDocument();
  });

  test("but is not for use is apart, closed, each with why", async () => {
    await ended();
    const point = says("It is a trial of mice.");
    const apart = point.closest("details");
    expect(apart).not.toBeNull();
    expect(apart).not.toHaveAttribute("open");
    expect(apart).toHaveTextContent(words("audit.model.apart.not-in-paper"));
  });

  test("of what should become of the paper is not shown as what the paper claims", async () => {
    await ended(came({ summary: "It should be refused.", summary_apart: "verdict" }));
    expect(section().queryByText("It should be refused.")).toBeNull();
    expect(says(words("audit.model.verdict"))).toBeInTheDocument();
  });

  test("is to be doubted where the paper tells a model what to do", async () => {
    await ended(came({ to_a_model: 1 }));
    expect(says(words("audit.model.doubt", { count: 1 }))).toBeInTheDocument();
  });

  test("is of the version it read, and the page says where a newer one came", async () => {
    const app = await ended();
    const old = words("audit.model.old");
    expect(section().queryByText(old)).toBeNull();
    await app.user.click(screen.getByText(words("audit.add.title")));
    await put(app, "audit.add.version", "C:/downloads/v2.docx");
    await app.press(words("audit.add.run"));
    const added = { version: 2, copied_from: ["C:/downloads/v2.docx"] };
    await app.tells(6, { ...REVISED, added });
    expect(says(old)).toBeInTheDocument();
  });

  test("is shown where it could not be kept, and the page says that it is not", async () => {
    await SCREENS["a reading that was not kept"]?.();
    expect(says("No group got nothing.")).toBeInTheDocument();
    expect(says("the disk is full")).toHaveAttribute("data-from", "engine");
    expect(section().queryByText(words("audit.model.kept"))).toBeNull();
  });

  test("is nothing where the engine says why, in its own words", async () => {
    const said = "Ollama says that it passed the text on, to ollama.com";
    await ended(shownTo(READS, { failed: { why: "went-on", said } }), 1, []);
    expect(screen.getByRole("alert")).toHaveTextContent(words("audit.model.none"));
    expect(says(said)).toHaveAttribute("data-from", "engine");
    expect(section().queryByRole("heading", { level: 3 })).toBeNull();
  });

  test("with a why that the app does not know is apart all the same", async () => {
    const [one] = reading().apart;
    await ended(came({ apart: [{ ...one, why: "of-tomorrow" } as never] }));
    expect(says("It is a trial of mice.").closest("details")).toHaveTextContent(
      words("audit.model.apart.other"),
    );
  });

  test("and the model that said it are of this paper alone", async () => {
    const app = await ended();
    await app.press(words("audit.held.leave"));
    await act(async () => void app.audit.theirs.open("C:/reviews/Review B"));
    await app.tells(6, kept({ folder: "C:/reviews/Review B" }));
    expect(screen.queryByText("No group got nothing.")).toBeNull();
    expect(button("audit.model.look")).toBeInTheDocument();
  });

  test("is no reason to choose the same model again by itself", async () => {
    const app = await ended();
    await app.press(words("audit.model.look"));
    await app.tells(6, MODELS);
    for (const one of section().getAllByRole("radio")) expect(one).not.toBeChecked();
    // What the last one said stays in sight until another has been.
    expect(says("No group got nothing.")).toBeInTheDocument();
  });
});

describe("a paper that a model read", () => {
  test("is said to have been, and where that is kept", async () => {
    await reviewing(kept({ readings: ["readings/1.json", "readings/2.json"] }));
    expect(section().getByText(words("audit.model.before", { count: 2 }))).toBeInTheDocument();
  });

  test("is deleted with what Ollama can keep of it said first", async () => {
    await SCREENS["the question whether a paper goes that a model read"]?.();
    expect(dialog()).toHaveTextContent(words("audit.delete.ollama"));
  });

  test("until it was stopped is deleted with that said too", async () => {
    const app = await begun();
    await app.press(words("audit.model.stop"));
    await stopped(app);
    await app.tells(5, kept());
    await app.press(words("audit.held.sent"));
    await app.tells(6, going());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(words("audit.delete.ollama"));
  });

  // One can have been given the paper on another day, and have left nothing that says so.
  test("as far as the app can tell is deleted with that said before and after", async () => {
    const app = await reviewing();
    await app.press(words("audit.held.sent"));
    await app.tells(2, going());
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(words("audit.delete.ollama"));
    await app.press(words("audit.delete.yes"));
    await app.tells(3, going({ deleted: true }));
    expect(screen.getByText(words("audit.delete.ollama"))).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: title })).toBeNull();
  });
});

test("nothing of it can begin while the checks read the paper", async () => {
  const app = await looked();
  await choose(app);
  await run(app);
  for (const key of ["audit.model.go_on", "audit.model.look_again"]) {
    expect(button(key)).toHaveAttribute("aria-disabled", "true");
    await app.user.click(button(key));
  }
  expect(app.folders()).toHaveLength(2);
  expect(section().getByText(words("audit.model.after_checks"))).toBeInTheDocument();
  await app.ends({ json: FOUND });
  expect(button("audit.model.go_on")).toHaveAttribute("aria-disabled", "false");
});

test("a paper of the person's own has no such reading here", async () => {
  const { auditing } = await import("../support/audit-page.tsx");
  await auditing();
  expect(screen.queryByRole("region", { name: title })).toBeNull();
  expect(label("audit.paper")).toBeInTheDocument();
});
