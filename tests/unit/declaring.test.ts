// What an author declares of the AI use no record shows: how it is filled in, what is still missing, and
// what the engine is then given.

import { describe, expect, test } from "vitest";
import {
  answered,
  askedOf,
  begun,
  changed,
  type Draft,
  holds,
  missingOf,
  withAnother,
  without,
} from "../../src/ai-use/declaring.ts";
import type { AiUse } from "../../src/ai-use/told.ts";
import { ALL_SAID, CHAT, DECLARED, HELPER, NOTHING_SAID } from "../support/ai-use.ts";

/** Filled in by the first author. */
const by = (draft: Draft): Draft => ({ ...draft, by: "Ada Example" });
const filled = (told: AiUse, draft: Draft) => {
  const asked = askedOf(draft, told);
  if (!asked) throw new Error("something is missing in it");
  return asked;
};
/** Nothing declared, and one use filled in. */
const oneUse = (use: Partial<typeof CHAT> = {}) => {
  const draft = by(answered(begun(NOTHING_SAID), true));
  return changed(draft, draft.uses[0]?.id ?? -1, { ...CHAT, ...use });
};

describe("where nothing is declared", () => {
  test("the author, the answer and the responsibility are all left for the person to give", () => {
    expect(begun(NOTHING_SAID)).toEqual({ by: null, more: null, uses: [], reviewed: false });
    const { by: who, more } = missingOf(begun(NOTHING_SAID), NOTHING_SAID);
    expect([who, more]).toEqual([true, true]);
    expect(askedOf(begun(NOTHING_SAID), NOTHING_SAID)).toBeNull();
  });

  test("a no is sent as one, and only once somebody says it", () => {
    const no = answered(begun(NOTHING_SAID), false);
    expect(askedOf(no, NOTHING_SAID)).toBeNull();
    expect(filled(NOTHING_SAID, by(no)).values).toEqual({
      subject: "ai-use",
      as_: "Ada Example",
      none: true,
      agreed: NOTHING_SAID.fingerprint,
    });
  });

  test("a yes begins one use, and an empty one is not sent", () => {
    const yes = by(answered(begun(NOTHING_SAID), true));
    expect(yes.uses).toHaveLength(1);
    const { uses } = missingOf(yes, NOTHING_SAID);
    expect([...uses.values()]).toEqual([{ tool: true, purpose: true, what: true }]);
    expect(askedOf(yes, NOTHING_SAID)).toBeNull();
  });

  test.each(["tool", "what"] as const)("a use whose %s is only spaces is not sent", (field) => {
    expect(askedOf(oneUse({ [field]: "  \n " }), NOTHING_SAID)).toBeNull();
  });

  test("a use is sent with what it says, on one line, and with no maker where none is given", () => {
    const { values, gone } = filled(NOTHING_SAID, oneUse({ provider: "", what: " it\n helped " }));
    expect(values).toEqual({
      subject: "ai-use",
      as_: "Ada Example",
      tool: [CHAT.tool],
      provider: [""],
      purpose: [CHAT.purpose],
      what: ["it helped"],
      agreed: NOTHING_SAID.fingerprint,
    });
    expect(gone).toEqual({ uses: [], reviewed: false, unread: [], by: null });
  });

  test("what was typed is kept through a no, and is not sent with it", () => {
    const no = answered(oneUse(), false);
    expect(filled(NOTHING_SAID, no).values).toMatchObject({ none: true });
    expect(filled(NOTHING_SAID, no).values).not.toHaveProperty("tool");
    expect(answered(no, true).uses).toEqual(oneUse().uses);
  });
});

describe("where something is declared", () => {
  test("it begins with that, but for who says it and the responsibility, which are given each time", () => {
    const told = { ...ALL_SAID, declaration: { ...DECLARED, reviewed: true } };
    const draft = begun(told);
    expect([draft.by, draft.more, draft.reviewed]).toEqual([null, true, false]);
    expect(draft.uses.map(({ tool, provider }) => [tool, provider])).toEqual([
      [CHAT.tool, CHAT.provider],
      [HELPER.tool, ""],
    ]);
    expect(begun({ ...told, declaration: { ...DECLARED, uses: [] } }).more).toBe(false);
  });

  test("what is declared before is sent again, and nothing is taken out", () => {
    const { values } = filled(ALL_SAID, by(begun(ALL_SAID)));
    expect(values).toMatchObject({
      tool: [CHAT.tool, HELPER.tool],
      purpose: [CHAT.purpose, HELPER.purpose],
    });
    expect(values).not.toHaveProperty("replace");
  });

  test("another is added beside those", () => {
    const more = withAnother(by(begun(ALL_SAID)));
    const id = more.uses.at(-1)?.id ?? -1;
    expect(new Set(more.uses.map((one) => one.id)).size).toBe(3);
    const { values } = filled(ALL_SAID, changed(more, id, { ...CHAT, tool: "Another" }));
    expect(values.tool).toEqual([CHAT.tool, HELPER.tool, "Another"]);
    expect(values).not.toHaveProperty("replace");
  });

  test("one that is removed or changed is said to go, and only then is the engine told to replace", () => {
    const draft = by(begun(ALL_SAID));
    const [first, second] = draft.uses.map((one) => one.id);
    const less = filled(ALL_SAID, without(draft, first ?? -1));
    expect(less.gone.uses).toEqual([CHAT]);
    expect(less.values).toMatchObject({ tool: [HELPER.tool], replace: true });
    const other = filled(ALL_SAID, changed(draft, second ?? -1, { what: "did something else" }));
    expect(other.gone.uses).toEqual([HELPER]);
    expect(other.values.replace).toBe(true);
    const none = filled(ALL_SAID, answered(draft, false));
    expect(none.gone.uses).toEqual([CHAT, HELPER]);
    expect(none.values).toMatchObject({ none: true, replace: true });
  });

  test("the last one that is removed leaves the question to answer again, not a no", () => {
    const told = { ...ALL_SAID, declaration: { ...DECLARED, uses: [CHAT] } };
    const draft = by(begun(told));
    const empty = without(draft, draft.uses[0]?.id ?? -1);
    expect([empty.more, empty.uses]).toEqual([null, []]);
    expect(askedOf(empty, told)).toBeNull();
  });

  test("another author's name goes with their declaration, which the engine lets go", () => {
    expect(filled(ALL_SAID, by(begun(ALL_SAID))).gone.by).toBeNull();
    const { gone, values } = filled(ALL_SAID, { ...begun(ALL_SAID), by: "Blaise Sample" });
    expect(gone).toMatchObject({ by: "Ada Example", uses: [] });
    expect(values).not.toHaveProperty("replace");
  });

  test("the responsibility that was declared goes where it is not given again", () => {
    const told = { ...ALL_SAID, declaration: { ...DECLARED, reviewed: true } };
    const left = filled(told, by(begun(told)));
    expect(left.gone.reviewed).toBe(true);
    expect(left.values).toMatchObject({ replace: true });
    expect(left.values).not.toHaveProperty("reviewed");
    const given = filled(told, { ...by(begun(told)), reviewed: true });
    expect(given.gone.reviewed).toBe(false);
    expect(given.values).toMatchObject({ reviewed: true });
    expect(given.values).not.toHaveProperty("replace");
  });
});

test("words the engine cannot read as a declaration are said to go, whatever else is declared", () => {
  const told = { ...NOTHING_SAID, unread: ["we used a chat"] };
  expect(begun(told).more).toBeNull();
  const { gone, values } = filled(told, by(answered(begun(told), false)));
  expect(gone.unread).toEqual(["we used a chat"]);
  expect(values).toMatchObject({ none: true, replace: true });
});

test("a purpose or an author the engine does not list is asked for again", () => {
  const odd = {
    ...DECLARED,
    uses: [
      { ...CHAT, purpose: "poetry" },
      { ...CHAT, tool: null },
    ],
  };
  const told = { ...ALL_SAID, declaration: odd };
  const { by: who, uses } = missingOf({ ...begun(told), by: "Nobody" }, told);
  expect(who).toBe(true);
  expect([...uses.values()]).toEqual([
    { tool: false, purpose: true, what: false },
    { tool: true, purpose: false, what: false },
  ]);
});

test("the responsibility is of tools, so it is not sent where there is none", () => {
  const bare = {
    ...NOTHING_SAID,
    kinds: NOTHING_SAID.kinds.map((one) => ({ ...one, records: [] })),
  };
  const no = { ...by(answered(begun(bare), false)), reviewed: true };
  expect(filled(bare, no).values).not.toHaveProperty("reviewed");
  // A record is of a tool too, and so is one that cannot be read.
  expect(filled(NOTHING_SAID, no).values).toMatchObject({ reviewed: true });
  const damaged = [{ record: "ai-use/a.yaml", why: "it is cut short", later: false }];
  expect(filled({ ...bare, damaged }, no).values).toMatchObject({ reviewed: true });
});

test("a declaration holds what was asked where it says it all, and says no more", () => {
  const asked = filled(ALL_SAID, { ...by(begun(ALL_SAID)), reviewed: true });
  const now = { ...DECLARED, reviewed: true };
  expect(holds(now, asked)).toBe(true);
  expect(holds({ ...now, uses: [...now.uses].reverse() }, asked)).toBe(false);
  expect(holds({ ...now, declared_by: "Blaise Sample" }, asked)).toBe(false);
  expect(holds({ ...now, reviewed: false }, asked)).toBe(false);
  expect(holds({ ...now, uses: [CHAT] }, asked)).toBe(false);
  expect(holds(null, asked)).toBe(false);
});
