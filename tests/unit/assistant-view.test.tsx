// The assistant's page: the question before anything goes, the conversation, and how each turn ends.

import "vscode-jsonrpc/node";
import { act, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import {
  answers as answered,
  asks as asked,
  ended,
  HERE,
  HOLDS,
  LAB,
  LETTER,
  MISTRAL,
  SENDING,
  settled,
  words as told,
  without,
} from "../support/assistant.ts";
import { LARGE, opened, words } from "../support/assistant-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";

const button = (name: string) => screen.queryByRole("button", { name });
const isOff = (name: string) => button(name)?.getAttribute("aria-disabled") === "true";
const page = () => document.body.textContent ?? "";
const talk = () => document.querySelector<HTMLElement>(".talk");

describe("before anything is sent", () => {
  test("choosing a model shows what would go, and asks", async () => {
    const { asks, engine } = await opened();
    await asks();
    const shown = page();
    for (const one of SENDING.sends) expect(shown).toContain(one.says);
    for (const one of ["mistral/large", "Mistral", MISTRAL.host, SENDING.asked, SENDING.mind]) {
      expect(shown).toContain(one);
    }
    // What the provider does with it, whole and not behind a click.
    expect(shown).toContain("what Mistral says of training");
    expect(document.querySelector(".provider details")).toBeNull();
    expect(engine.requests.map((one) => one.method)).toEqual(["assistant/ask"]);
  });

  test("what a kind holds that its name does not say stands with it, before the yes", async () => {
    const { asks } = await opened();
    await asks();
    const kinds = within(screen.getByRole("list", { name: words("question.sends") }));
    const shown = kinds.getAllByRole("listitem").map((one) => one.textContent);
    expect(shown).toEqual(SENDING.sends.map(({ kind, says }) => says + (HOLDS[kind] ?? "")));
  });

  test("that the paper keeps a record of it is said before the yes, and again beside a new one", async () => {
    const { asks, press } = await opened();
    await asks();
    expect(page()).toContain(words("recorded"));
    await press(words("question.yes"));
    expect(page()).toContain(words("recorded"));
  });

  test("nothing begins before the person's own press", async () => {
    const { asks, press, engine } = await opened();
    await asks();
    expect(engine.of("begin")).toEqual([]);
    await press(words("question.yes"));
    expect(engine.of("begin")).toHaveLength(1);
  });

  test("where nothing may be sent the reason stands first, and the yes does nothing", async () => {
    const { asks, press, engine } = await opened();
    await asks({ stops: ["The custodian of the data says no."], fingerprint: null });
    expect(screen.getByRole("alert").textContent).toContain("The custodian of the data says no.");
    expect(isOff(words("question.yes"))).toBe(true);
    await press(words("question.yes"));
    expect(engine.of("begin")).toEqual([]);
    await press(words("question.again"));
    expect(engine.of("ask")).toHaveLength(2);
  });

  test("a provider with no key is asked for one before the yes", async () => {
    const { asks, press, user, engine } = await opened({ keys: [] });
    await asks();
    expect(isOff(words("question.yes"))).toBe(true);
    await press(i18n.t("keys.add_for", { who: "Mistral" }));
    await user.type(screen.getByLabelText(i18n.t("keys.for", { who: "Mistral" })), "invented");
    await press(i18n.t("keys.keep"));
    await press(words("question.yes"));
    expect(engine.of("begin")).toHaveLength(1);
  });

  test("the person leaves the code out, and says yes to what is shown then", async () => {
    const { asks, user, engine, gives } = await opened();
    await asks();
    await user.click(screen.getByRole("switch", { name: /code/ }));
    expect(engine.of("ask").at(-1)?.params.leave_out).toEqual(["code"]);
    expect(isOff(words("question.yes"))).toBe(true);
    await gives("ask", { ...SENDING, ...without("code") });
    expect(page()).toContain("you left it out");
    expect(screen.getByRole<HTMLInputElement>("switch", { name: /code/ }).checked).toBe(true);
    expect(isOff(words("question.yes"))).toBe(false);
  });

  test("a model of this computer sends nothing out, and the page says so", async () => {
    const { asks } = await opened({ keys: [] });
    await asks({ to: HERE });
    expect(page()).toContain(words("question.here"));
    expect(page()).not.toContain(words("question.price"));
    expect(isOff(words("question.yes"))).toBe(false);
  });

  test("a server the paper adds here is not said to keep it here", async () => {
    const { asks } = await opened({ keys: [] });
    await asks({ to: { ...LAB, goes: "this-machine", where: "this machine", key: null } });
    expect(page()).not.toContain(words("question.here"));
    expect(page()).toContain(i18n.t("panel.added"));
    expect(page()).toContain(i18n.t("terms.trains.unknown"));
  });

  test("a place that is not known is said not to be", async () => {
    const { asks } = await opened({ keys: [] });
    await asks({ to: { ...HERE, goes: "not-known", terms: MISTRAL.terms } });
    expect(page()).toContain(i18n.t("models.unsure"));
    expect(page()).not.toContain(words("question.here"));
  });

  test("a question the engine cannot make says why, over the models", async () => {
    const { press, answers } = await opened();
    await press(words("choose.use_for", { model: "mistral/large" }));
    await answers("ask", { kind: "refused", code: -32602, said: "paper.yaml: no", data: null });
    expect(screen.getByRole("alert").textContent).toContain("paper.yaml: no");
    expect(button(words("choose.use_for", { model: "mistral/large" }))).not.toBeNull();
  });
});

describe("the conversation", () => {
  test("what the model writes is plain text, whatever it looks like", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    const odd =
      '<img src="https://example.org/?q=412">\n![x](https://example.org/x) **bold** <b>b</b>';
    await tells(told(odd));
    const said = document.querySelector('[data-from="model"]');
    expect(said?.textContent).toBe(odd);
    expect(said?.children).toHaveLength(0);
    expect(document.querySelectorAll(".talk :is(img, a, b, strong)")).toHaveLength(0);
  });

  test("an answer keeps the name of the model that gave it", async () => {
    const small = { ...LARGE, reader: "mistral/small", model: "small" };
    const { begins, says, tells, gives, press } = await opened({ models: [LARGE, small] });
    /** The names over the answers, each with what stands under it. */
    const answers = () =>
      [...document.querySelectorAll(".turn h3 ~ h3")].map((one) => [
        one.textContent,
        one.nextElementSibling?.textContent,
      ]);
    await begins();
    await says("one");
    await tells(told("From the large one."), asked("1"), answered("1"), told("Half of"));
    await gives("turn", ended("steps", { waits: true }));
    expect(answers()).toEqual([["mistral/large", "From the large one."]]);
    await press(words("question.another"));
    await press(words("choose.use_for", { model: "mistral/small" }));
    await gives("ask", { ...SENDING, model: "mistral/small", fingerprint: "d".repeat(64) });
    await press(words("question.yes_same"));
    expect(answers()).toEqual([["mistral/large", "From the large one."]]);
    // The same turn goes on with the other, whose words begin where its own answer does.
    await press(words("ended.go_on"));
    await tells(told("From the small one."));
    expect(answers()).toEqual([
      ["mistral/large", "From the large one."],
      ["mistral/small", "From the small one."],
    ]);
    expect(talk()?.textContent).not.toContain("Half of");
  });

  test("each tool has a line, which opens to all that the model was given", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    await tells(asked("1", "read_text", { file: "main.md" }));
    const use = document.querySelector(".use");
    expect(use?.textContent).toContain("Read the paper's text");
    expect(use?.querySelector(".chip")?.textContent).toBe(words("use.reads"));
    await tells(answered("1"));
    expect(use?.querySelector("summary")?.textContent).toContain("Methods");
    expect(use?.querySelector(".chip")).toBeNull();
    const details = use?.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain('{"exit": 0, "text": "We included 412 adults."}');
    expect(details?.textContent).toContain('"file": "main.md"');
  });

  test("a tool that did not run says so, without being opened", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    const text = "Not run: the person has not agreed to send you that.";
    await tells(asked("1", "check"), answered("1", { failed: true, line: null, text }));
    expect(document.querySelector(".use summary .chip")?.textContent).toBe(words("use.failed"));
  });

  test("what somebody else hid in what was read stands beside its line", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    await tells(asked("1"), answered("1", { found: ["a comment hidden from the reader"] }));
    const note = document.querySelector(".use > .note");
    expect(note?.textContent).toContain("a comment hidden from the reader");
    expect(note?.closest("details")).toBeNull();
  });

  test("a tool that waits says for what", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    await tells(asked("1", "check"), { event: "tool-waits", call: "1", command: "build" });
    const status = screen.getAllByRole("status").map((one) => one.textContent);
    expect(status).toContain(`${words("talk.waiting")} build`);
  });

  test("the tokens are the provider's count, and nothing is said of a price", async () => {
    const { begins, says, tells } = await opened();
    await begins();
    await says("one");
    await tells({ event: "counted", sent: 12_345, received: 1 });
    const counted = document.querySelector(".counted")?.textContent;
    expect(counted).toContain("12,345 tokens sent.");
    expect(counted).toContain("1 token received.");
  });

  test("Enter makes a new line, and with Ctrl it sends", async () => {
    const { begins, user, field, engine } = await opened();
    await begins();
    expect(document.activeElement).toBe(field());
    await user.type(field(), "one{Enter}two");
    expect(engine.of("turn")).toEqual([]);
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(engine.of("turn").at(-1)?.params.said).toBe("one\ntwo");
    expect(field().value).toBe("");
  });

  test("what was said takes its room, and the field and Stop stay in view", async () => {
    const { begins, says } = await opened();
    await begins();
    const shown = vi.spyOn(Element.prototype, "scrollIntoView");
    await says("one");
    expect(shown.mock.contexts).toEqual([document.querySelector("form")]);
    shown.mockRestore();
    expect(document.querySelector("form")?.contains(button(words("talk.stop")))).toBe(true);
  });

  test("the next message can be typed while the model answers, and is not sent", async () => {
    const { begins, says, user, field, engine } = await opened();
    await begins();
    await says("one");
    await user.type(field(), "two{Control>}{Enter}{/Control}");
    expect(engine.of("turn")).toHaveLength(1);
    expect(field().value).toBe("two");
    expect(isOff(words("talk.send"))).toBe(true);
  });

  test("text that is not saved is saved before the model reads the paper", async () => {
    const { begins, text, user, field, press, engine, gives } = await opened();
    await begins();
    await act(async () => text.types());
    expect(page()).toContain(words("talk.unsaved"));
    await user.type(field(), "one");
    await press(words("talk.save_and_send"));
    expect(text.saves).toBe(1);
    expect(engine.of("turn")).toHaveLength(1);
    expect(page()).not.toContain(words("talk.unsaved"));
    await gives("turn", ended("steps", { waits: true }));
    await act(async () => text.types());
    await press(words("ended.go_on"));
    expect(text.saves).toBe(2);
    expect(engine.of("turn")).toHaveLength(2);
  });

  test("where the text cannot be saved nothing is sent, and the message stays", async () => {
    const { begins, text, user, field, press, engine, went } = await opened();
    await begins();
    await act(async () => text.types(true));
    await user.type(field(), "one{Control>}{Enter}{/Control}");
    expect(engine.of("turn")).toEqual([]);
    expect(field().value).toBe("one");
    expect(screen.getByRole("alert").textContent).toContain(words("talk.not_saved"));
    await press(i18n.t("build.to_text"));
    expect([text.led, went.write]).toEqual([1, 1]);
  });

  test("Stop is there while the model answers, and says what it cannot do", async () => {
    const { begins, says, press, gives, engine, field } = await opened();
    await begins();
    expect(button(words("talk.stop"))).toBeNull();
    await says("one");
    await press(words("talk.stop"));
    expect(engine.of("stop")).toHaveLength(1);
    expect(page()).toContain(words("talk.ending"));
    await gives("turn", ended("stopped", { waits: true }));
    expect(button(words("talk.stop"))).toBeNull();
    // The button that had the focus is gone.
    expect(document.activeElement).toBe(field());
  });

  test("a screen reader is told that it answers and how it ended, and not each word", async () => {
    const { begins, says, tells, gives } = await opened();
    await begins();
    await says("one");
    const said = () => screen.getAllByRole("status").map((one) => one.textContent);
    expect(said()).toContain(words("talk.answering"));
    await tells(told("We included 412."));
    expect(said().join("")).not.toContain("412");
    expect(talk()?.getAttribute("aria-live")).toBe("off");
    await gives("turn", ended("answered"));
    expect(said()).toContain(words("ended.answered"));
  });

  test("the page can be left and come back to, with all that was said", async () => {
    const { begins, says, tells, gives, unmount, comes, press, went } = await opened();
    await begins();
    await says("one");
    await tells(told("We incl"));
    await press(words("back"));
    expect(went.back).toBe(1);
    unmount();
    await tells(told("uded 412."));
    await gives("turn", ended("answered"));
    await act(async () => {
      comes();
      await settled();
    });
    expect(talk()?.textContent).toContain("We included 412.");
  });
});

describe("how a turn ends", () => {
  /** The page once a turn ended so. */
  const endedSo = async (how: string, more: object = {}) => {
    const all = await opened();
    await all.begins();
    await all.says("one");
    await all.gives("turn", ended(how, more));
    return all;
  };

  test("answered, there is nothing more to do", async () => {
    await endedSo("answered");
    for (const one of ["ended.again", "ended.go_on"]) expect(button(words(one))).toBeNull();
    expect(page()).not.toContain(words("ended.why"));
  });

  test.each([
    ["steps", "ended.go_on"],
    ["stopped", "ended.again"],
    ["failed", "ended.again"],
  ])("%s, the turn can go on, and it is the person who says so", async (how, name) => {
    const { press, engine } = await endedSo(how, {
      waits: true,
      kind: "network",
      why: "no answer",
    });
    expect(page()).toContain(words(`ended.${how}`));
    expect(engine.of("turn")).toHaveLength(1);
    await press(words(name));
    expect(engine.of("turn").at(-1)?.params.said).toBeNull();
  });

  test.each(["cut-short", "declined", "no-tools", "failed"])(
    "%s, the engine says why",
    async (how) => {
      await endedSo(how, { why: "Mistral said something of it", kind: "one-to-come" });
      expect(page()).toContain(words(`ended.${how}`));
      expect(page()).toContain("Mistral said something of it");
    },
  );

  test("a model without tools leads to another, for the same conversation", async () => {
    const { press, engine, gives } = await endedSo("no-tools", { waits: true });
    await press(words("question.another"));
    expect(page()).toContain(words("choose.says"));
    await press(words("choose.use_for", { model: "mistral/large" }));
    await gives("ask", SENDING);
    await press(words("question.yes_same"));
    expect(engine.of("begin")).toHaveLength(1);
    expect(talk()?.textContent).toContain("one");
  });

  test("a key the provider refused can be replaced here", async () => {
    await endedSo("failed", { kind: "auth", why: "Mistral refused the key", waits: true });
    expect(button(i18n.t("keys.replace_for", { who: "Mistral" }))).not.toBeNull();
  });

  test.each([
    ["not-agreed", "question.again", "ask"],
    ["another-provider", "talk.fresh", "end"],
    ["another-paper", "talk.fresh", "end"],
    ["read-before", "talk.fresh", "end"],
  ])("refused as %s, nothing was sent, and the way on is shown", async (kind, name, request) => {
    const { engine, field } = await endedSo("refused", { kind, why: "nothing was sent: no" });
    const alert = screen.getByRole("alert").textContent;
    expect(alert).toContain(words("not_given.back"));
    expect(alert).toContain(words(`refused.${kind}`));
    expect(field().value).toBe("one");
    const before = engine.of(request).length;
    const [way] = await screen.findAllByRole("button", { name: words(name) });
    expect(way?.className).toBe("main-button");
    await act(async () => way?.click());
    expect(engine.of(request)).toHaveLength(before + 1);
  });

  test("refused as it went on, no message is said to be back", async () => {
    const { press, gives } = await endedSo("stopped", { waits: true });
    await press(words("ended.again"));
    await gives("turn", ended("refused", { kind: "not-agreed", why: "no" }));
    expect(screen.getByRole("alert").textContent).toContain(words("not_given.turn"));
    expect(page()).not.toContain(words("not_given.back"));
  });

  test("refused for a reason to come, the engine's words say it", async () => {
    await endedSo("refused", { kind: "one-to-come", why: "nothing was sent: the moon is full" });
    expect(screen.getByRole("alert").textContent).toContain("the moon is full");
  });

  test("where the shell has no key, nothing was sent and one can be given", async () => {
    const { begins, says, answers, shell, field } = await opened();
    await begins();
    shell.kept.clear();
    await says("one");
    const fault = { code: "no-key", quoted: "MISTRAL_API_KEY" } as const;
    await answers("turn", { kind: "unsent", fault });
    expect(screen.getByRole("alert").textContent).toContain("MISTRAL_API_KEY");
    expect(field().value).toBe("one");
  });

  test("where it is not known whether it was sent, that is said", async () => {
    const { begins, says, answers } = await opened();
    await begins();
    await says("one");
    await answers("turn", { kind: "refused", code: -32603, said: "KeyError: x", data: null });
    expect(page()).toContain(words("ended.not-known"));
    expect(page()).toContain("KeyError: x");
    expect(page()).not.toContain(words("not_given.turn"));
  });

  test("an engine that stopped took the conversation with it, and a new one is asked about", async () => {
    const { begins, says, answers, engine, press } = await opened();
    await begins();
    await says("one");
    await act(async () => engine.becomes("starting"));
    await answers("turn", { kind: "lost" });
    await act(async () => engine.becomes("ready"));
    expect(page()).toContain(words("ended.lost"));
    expect(isOff(words("talk.send"))).toBe(true);
    await press(words("talk.fresh"));
    expect(engine.of("ask")).toHaveLength(2);
  });
});

describe("the journal's letter", () => {
  test("a paper with no round has no question about one", async () => {
    const { begins } = await opened();
    await begins();
    expect(screen.queryByRole("region", { name: words("letter.title") })).toBeNull();
  });

  test("each round is asked about apart, with the engine's words, and a no gives nothing", async () => {
    const { begins, press, says, engine, gives } = await opened({ rounds: [1, 2] });
    const second = { ...LETTER, round: 2, fingerprint: "e".repeat(64) };
    await begins({}, [LETTER, second]);
    expect(page()).toContain(words("letter.says", { count: 2, rounds: ["1", "2"] }));
    await press(words("letter.ask", { round: 2 }));
    const question = within(screen.getByRole("alertdialog"));
    for (const one of [LETTER.sends, LETTER.mind, LETTER.asked, MISTRAL.host, LETTER.model]) {
      expect(screen.getByRole("alertdialog").textContent).toContain(one);
    }
    await act(async () => question.getByRole("button", { name: i18n.t("ask.no") }).click());
    await says("one");
    expect(engine.of("turn").at(-1)?.params.letters).toEqual([]);
    await gives("turn", ended("answered"));
    await press(words("letter.ask", { round: 2 }));
    await press(words("letter.yes"));
    // The button that led here is gone.
    expect(document.activeElement?.textContent).toBe(words("letter.title"));
    expect(page()).toContain(words("letter.agreed", { round: 2 }));
    expect(button(words("letter.ask", { round: 2 }))).toBeNull();
    expect(button(words("letter.ask", { round: 1 }))).not.toBeNull();
    await says("two");
    expect(engine.of("turn").at(-1)?.params.letters).toEqual([
      { round: 2, agreed: second.fingerprint },
    ]);
  });

  test("a letter that may not go says why, with no button", async () => {
    const { begins } = await opened({ rounds: [1] });
    await begins({}, [{ ...LETTER, fingerprint: null, stops: ["The custodian says no."] }]);
    expect(page()).toContain("The custodian says no.");
    expect(button(words("letter.ask", { round: 1 }))).toBeNull();
  });

  test("where the rounds could not be read, the page says what that means", async () => {
    const { begins } = await opened({ rounds: null });
    await begins();
    expect(page()).toContain(words("letter.unread"));
  });
});

type Page = Awaited<ReturnType<typeof opened>>;
const OPENED: Parameters<typeof opened>[0] = { rounds: [1, 2, 3] };
const KEPT = { ...LETTER, round: 3, fingerprint: null, stops: ["no"] };
const LETTERS = [LETTER, { ...LETTER, round: 2, fingerprint: "e".repeat(64) }, KEPT];
const USES = [
  told("Let me look."),
  asked("1", "read_text", { file: "main.md" }),
  answered("1", { found: ["a hidden comment"] }),
  asked("2", "one_to_come", null),
  answered("2", { failed: true, line: null, text: "There is no such tool." }),
  asked("3", "check"),
  { event: "counted", sent: 100, received: 20 },
] as const;

const STATES: [string, (page: Page) => Promise<void>, Parameters<typeof opened>[0]?][] = [
  ["the models", async () => {}],
  ["no model", async () => {}, { models: [] }],
  ["models that cannot be read", async () => {}, { unread: { kind: "lost" } }],
  [
    "the engine asked",
    async (one) => one.press(words("choose.use_for", { model: "mistral/large" })),
  ],
  ["the question", (one) => one.asks()],
  ["the question with no key", (one) => one.asks(), { keys: [] }],
  ["the question that stops", (one) => one.asks({ stops: ["no"], fingerprint: null })],
  ["the question of a server added", (one) => one.asks({ to: LAB, ...without("code") })],
  ["the question of a model here", (one) => one.asks({ to: HERE })],
  ["the question of a place not known", (one) => one.asks({ to: { ...HERE, goes: "not-known" } })],
  ["a conversation begun", (one) => one.begins({}, LETTERS), OPENED],
  [
    "the letter's question",
    async (one) => {
      await one.begins({}, LETTERS);
      await one.press(words("letter.ask", { round: 1 }));
    },
    OPENED,
  ],
  [
    "a turn under way",
    async (one) => {
      await one.begins({}, LETTERS);
      await one.says("論文");
      await one.tells(...USES, { event: "tool-waits", call: "3", command: "build" });
    },
    OPENED,
  ],
  ...["answered", "stopped", "steps", "cut-short", "declined", "no-tools", "failed"].map(
    (how): [string, (page: Page) => Promise<void>] => [
      `a turn that ended ${how}`,
      async (one) => {
        await one.begins();
        await one.says("one");
        await one.tells(...USES);
        await one.gives("turn", ended(how, { waits: true, why: "why", kind: "auth" }));
      },
    ],
  ),
  [
    "text that could not be saved",
    async (one) => {
      await one.begins();
      await act(async () => one.text.types(true));
      await one.user.type(one.field(), "one");
      await one.press(words("talk.save_and_send"));
    },
  ],
  [
    "a turn refused",
    async (one) => {
      await one.begins();
      await one.says("one");
      await one.gives("turn", ended("refused", { kind: "read-before", why: "why" }));
    },
  ],
  [
    "a conversation that is over",
    async (one) => {
      await one.begins();
      await one.says("one");
      await one.gives("turn", ended("stopped"));
      await act(async () => one.engine.becomes("starting"));
    },
  ],
];

describe("every state", () => {
  afterEach(() => i18n.changeLanguage("en"));

  test.each(STATES)("%s can be used by everyone", async (_, reach, given) => {
    await reach(await opened(given));
    const rules = { region: { enabled: false }, "color-contrast": { enabled: false } };
    const { violations } = await axe.run(document.body, { rules });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test.each(STATES)("%s has no word outside the catalogue", async (_, reach, given) => {
    await i18n.changeLanguage(INVENTED);
    await reach(await opened(given));
    expect(notTranslated(document.body)).toEqual([]);
  });
});
