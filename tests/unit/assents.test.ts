// The approvals and sign-offs of a paper: read from the engine, followed as the files change, and given.

import { expect, test } from "vitest";
import type { Approving, Signing } from "../../src/send/assented.ts";
import {
  APPROVAL,
  Assents,
  type AssentsOf,
  askedOf,
  draftOf,
  standingOf,
} from "../../src/send/assents.ts";
import { done, engine, project, ROOT } from "../support/ai-use.ts";
import {
  ADA,
  approved,
  BLAISE,
  DOUBT,
  NOBODY,
  NONE_TO_SIGN,
  OTHER,
  PRINT,
  RULE,
  saysApprovals,
  saysSignOffs,
  signed,
} from "../support/assents.ts";

const READS = ["approve", "sign"].map((command) => ({
  ...{ command, values: { json: true }, folder: ROOT },
}));
const WITH_RULE: Signing = { ...NONE_TO_SIGN, sign_offs: [RULE] };
const ALL = { ...NOBODY, authors: [approved(ADA), approved(BLAISE)] };

/** The page of a paper, once the engine has said these. */
async function read(approvals: Approving = NOBODY, signOffs: Signing = WITH_RULE) {
  const one = engine();
  const open = project();
  const assents = new Assents(one.turns).of(ROOT);
  const leave = assents.enter(open);
  const says = async (first = approvals, second = signOffs) => {
    await one.ends(saysApprovals(first));
    await one.ends(saysSignOffs(second));
  };
  await says();
  return { ...one, open, assents, leave, says };
}

/** The person says who they are, and presses the button. */
function presses(assents: AssentsOf, of: string, as = "Ada Example", note = "") {
  assents.fill(of, { as, note });
  const asked = askedOf(assents.state, of);
  if (!asked) throw new Error("nobody is chosen");
  void assents.give(asked);
}

test("it is the same for a folder however that is written, and another for another", () => {
  const all = new Assents(engine().turns);
  expect(all.of("c:\\papers\\論文\\")).toBe(all.of(ROOT));
  expect(all.of("C:/papers/two")).not.toBe(all.of(ROOT));
});

test("both are read as the person comes, and nothing is written", async () => {
  const { jobs, assents } = await read();
  expect(jobs.map(({ job, own }) => [job, own])).toEqual(READS.map((one) => [one, false]));
  expect(assents.state).toMatchObject({
    approvals: { told: NOBODY, failed: null },
    signOffs: { told: WITH_RULE, failed: null },
    ...{ doing: null, last: null, drafts: {} },
  });
});

test("one that cannot be read leaves the other, and what was said before", async () => {
  const { assents, ends } = await read();
  void assents.look();
  await ends(done(null, 2), "authors.yaml cannot be read");
  await ends(saysSignOffs(NONE_TO_SIGN));
  const { approvals, signOffs } = assents.state;
  expect(approvals).toMatchObject({
    told: NOBODY,
    failed: { said: "authors.yaml cannot be read" },
  });
  expect(signOffs).toMatchObject({ told: NONE_TO_SIGN, failed: null });
  expect(standingOf(assents.state)).toEqual({ kind: "unknown" });
  void assents.look();
  await ends(saysApprovals());
  await ends(done(null, 2));
  expect(assents.state.signOffs).toMatchObject({ told: NONE_TO_SIGN, failed: {} });
  expect(standingOf(assents.state)).toEqual({ kind: "unknown" });
});

test("both are read again when a file changes, as the app's own", async () => {
  const { jobs, open, assents, says } = await read();
  await open.becomes({ changes: 1 });
  await says({ ...NOBODY, fingerprint: OTHER });
  expect(jobs.map((one) => one.own)).toEqual([false, false, true, true]);
  expect(assents.state.approvals.told?.fingerprint).toBe(OTHER);
});

test("one that gave way to what the person runs is read again after it, both of it", async () => {
  const { jobs, ends, open, says, assents } = await read();
  await open.becomes({ changes: 1 });
  await ends({ kind: "stopped" });
  await ends(saysApprovals(ALL));
  await ends({ kind: "stopped" });
  expect(assents.state.approvals.told).toMatchObject(NOBODY);
  await says(ALL);
  expect(jobs.map((one) => one.job.command)).toEqual([
    ...["approve", "sign", "approve", "approve", "sign", "approve", "sign"],
  ]);
  expect(assents.state.approvals.told).toMatchObject(ALL);
});

test("an approval is given in one person's name, of what was shown, and by nothing but this", async () => {
  const { jobs, assents, ends, says } = await read();
  presses(assents, APPROVAL, "Ada Example", "  as read ");
  expect(jobs.at(-1)).toMatchObject({
    own: false,
    job: {
      ...{ command: "approve", folder: ROOT },
      values: { as_: "Ada Example", agreed: PRINT, note: "as read" },
    },
  });
  expect(assents.state.doing).toBe("writing");
  await ends(done());
  expect(assents.state.doing).toBe("answered");
  await says({ ...NOBODY, authors: [approved(ADA, "as read"), BLAISE] });
  expect(assents.state).toMatchObject({
    ...{ doing: null, drafts: {}, last: { kind: "given", of: APPROVAL, name: "Ada Example" } },
  });
});

test("a sign-off is given for one thing, with what stands for that one", async () => {
  const other = { ...RULE, id: "G4/other", fingerprint: OTHER };
  const { jobs, assents, ends, says } = await read(NOBODY, {
    ...NONE_TO_SIGN,
    sign_offs: [other, RULE],
  });
  presses(assents, RULE.id);
  expect(jobs.at(-1)?.job).toMatchObject({
    command: "sign",
    values: { as_: "Ada Example", agreed: PRINT, finding: RULE.id },
  });
  await ends(done());
  await says(NOBODY, { ...NONE_TO_SIGN, sign_offs: [other, signed(RULE)] });
  expect(assents.state.last).toMatchObject({ kind: "given", of: RULE.id });
});

test("where the paper changed between the page and the press, that is why nothing was written", async () => {
  const { assents, ends, says } = await read();
  presses(assents, APPROVAL);
  await ends(done(null, 2), "nothing was approved: the paper has changed");
  await says({ ...NOBODY, fingerprint: OTHER });
  expect(assents.state.last).toMatchObject({
    ...{ kind: "refused", why: "changed", said: "nothing was approved: the paper has changed" },
  });
});

test("where the engine refuses for another reason, that is said", async () => {
  const { assents, ends, says } = await read();
  presses(assents, RULE.id);
  await ends(done(null, 2), "only the corresponding author signs it");
  await says();
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "engine" });
  // What they filled in is still there.
  expect(draftOf(assents.state, RULE.id).as).toBe("Ada Example");
  // It is said until they fill in the same thing again.
  assents.fill(APPROVAL, { as: ADA.as, note: "" });
  expect(assents.state.last).toMatchObject({ kind: "refused" });
  assents.fill(RULE.id, { as: ADA.as, note: "It does." });
  expect(assents.state.last).toBeNull();
});

test("what is filled in while the one before is written stays, also once it is read again", async () => {
  const { assents, ends, says } = await read();
  presses(assents, APPROVAL);
  assents.fill(APPROVAL, { as: "Blaise Sample", note: "read twice" });
  const given = { ...NOBODY, authors: [approved(ADA), BLAISE] };
  await ends(done(null, 0));
  await says(given);
  assents.again();
  await says(given);
  expect(assents.state.last).toMatchObject({ kind: "given", name: "Ada Example" });
  expect(draftOf(assents.state, APPROVAL)).toMatchObject({
    as: "Blaise Sample",
    note: "read twice",
  });
});

test("one that ended with no answer was given where it stands, and not where it does not", async () => {
  const ways: [string, Approving, Signing][] = [
    [APPROVAL, { ...NOBODY, authors: [approved(ADA), BLAISE] }, WITH_RULE],
    [RULE.id, NOBODY, { ...NONE_TO_SIGN, sign_offs: [signed(RULE)] }],
  ];
  for (const [of, ...given] of ways) {
    const first = await read();
    presses(first.assents, of);
    await first.ends({ kind: "lost" } as never);
    await first.says(...given);
    expect(first.assents.state.last).toMatchObject({ kind: "given" });

    const second = await read();
    presses(second.assents, of);
    await second.ends({ kind: "lost" } as never);
    await second.says();
    expect(second.assents.state.last).toMatchObject({ kind: "refused", why: "engine" });
  }
});

test("one that ended with no answer was not given where another person gave theirs", async () => {
  const theirs = { ...signed(RULE), signed: { person: BLAISE.name, on: "2027-01-01", note: null } };
  const ways: [string, Approving, Signing][] = [
    [APPROVAL, { ...NOBODY, authors: [ADA, approved(BLAISE)] }, WITH_RULE],
    [RULE.id, NOBODY, { ...NONE_TO_SIGN, sign_offs: [theirs] }],
  ];
  for (const [of, ...given] of ways) {
    const { assents, ends, says } = await read();
    presses(assents, of);
    await ends({ kind: "lost" } as never);
    await says(...given);
    expect(assents.state.last).toMatchObject({ kind: "refused" });
  }
});

test("one that ended with no answer, and cannot be read after it, is not known", async () => {
  for (const [of, ...after] of [
    [APPROVAL, done(null, 2), saysSignOffs(WITH_RULE)],
    [RULE.id, saysApprovals(), done(null, 2)],
    [RULE.id, { kind: "stopped" } as const],
  ] as const) {
    const { assents, ends } = await read();
    presses(assents, of);
    await ends({ kind: "late" } as never);
    for (const one of after) await ends(one);
    expect(assents.state.last).toMatchObject({ kind: "refused", why: "not-known" });
  }
});

test("what was not known is settled by the next look, and goes where the page then shows it", async () => {
  for (const [authors, last] of [
    [[approved(ADA), BLAISE], { kind: "given" }],
    [[ADA, BLAISE], { kind: "refused", why: "engine" }],
  ] as const) {
    const { assents, ends, says } = await read();
    presses(assents, APPROVAL, "Ada Example", "as read");
    await ends({ kind: "lost" } as never);
    await ends(done(null, 2));
    await ends(saysSignOffs(WITH_RULE));
    expect(assents.state.last).toMatchObject({ why: "not-known" });
    // A look that fails too settles nothing.
    void assents.look();
    await ends(done(null, 2));
    await ends(saysSignOffs(WITH_RULE));
    expect(assents.state.last).toMatchObject({ why: "not-known" });
    void assents.look();
    await says({ ...NOBODY, authors: [...authors] });
    expect(assents.state.last).toMatchObject(last);
    // What they said with it is theirs, and does not wait there for the next person. Where nothing was
    // written it is still to be given.
    const { note } = draftOf(assents.state, APPROVAL);
    expect(note).toBe(last.kind === "given" ? "" : "as read");
  }
});

test("one that ended with no answer as the paper changed is not said to be unwritten", async () => {
  const { assents, ends, says } = await read();
  presses(assents, APPROVAL);
  await ends({ kind: "lost" } as never);
  // It was written, and is of the version before.
  const earlier = { ...ADA, state: "earlier" as const, approved_on: "2027-01-01" };
  const after = { ...NOBODY, fingerprint: OTHER, authors: [earlier, BLAISE] };
  await says(after);
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "not-known" });
  // The app reads it again by itself: they have not looked yet, and it is still said.
  assents.again();
  await says(after);
  expect(assents.state.last).toMatchObject({ kind: "refused", why: "not-known" });
  // The page shows where each stands, so once they look there is nothing to say.
  void assents.look();
  await says(after);
  expect(assents.state.last).toBeNull();
});

test("a name that was chosen is not chosen any more once what was shown has changed", async () => {
  const { open, assents, says } = await read();
  assents.fill(APPROVAL, { as: "Ada Example", note: "as read" });
  assents.fill(RULE.id, { as: "Ada Example", note: "" });
  await open.becomes({ changes: 1 });
  await says({ ...NOBODY, fingerprint: OTHER });
  expect(draftOf(assents.state, APPROVAL)).toEqual({ as: null, note: "as read", hasChanged: true });
  expect(askedOf(assents.state, APPROVAL)).toBeNull();
  // The other thing is as it was.
  expect(askedOf(assents.state, RULE.id)).toMatchObject({ values: { agreed: PRINT } });
  assents.fill(APPROVAL, { as: "Ada Example", note: "as read" });
  expect(askedOf(assents.state, APPROVAL)).toMatchObject({ values: { agreed: OTHER } });
});

test("who comes to the page later finds nobody chosen, and what was typed is there", async () => {
  const { assents, leave, open, says } = await read();
  assents.fill(APPROVAL, { as: "Ada Example", note: "as read" });
  leave();
  assents.enter(open);
  await says();
  expect(askedOf(assents.state, APPROVAL)).toBeNull();
  expect(draftOf(assents.state, APPROVAL)).toMatchObject({ as: null, note: "as read" });
});

test("what was typed with an approval goes once it is given, also where the person left meanwhile", async () => {
  const { assents, leave, open, ends, says } = await read();
  presses(assents, APPROVAL, "Ada Example", "as read");
  leave();
  assents.enter(open);
  await ends(done());
  await says({ ...NOBODY, authors: [approved(ADA), BLAISE] });
  expect(assents.state.last).toMatchObject({ kind: "given", name: "Ada Example" });
  // It is no other author's to give.
  expect(draftOf(assents.state, APPROVAL)).toMatchObject({ as: null, note: "" });
});

test("a note that is typed while the one before is written stays, also with no name to it yet", async () => {
  const { assents, leave, open, ends, says } = await read();
  presses(assents, APPROVAL, "Ada Example", "as read");
  leave();
  assents.enter(open);
  assents.fill(APPROVAL, { as: null, note: "but for the title" });
  await ends(done());
  await says({ ...NOBODY, authors: [approved(ADA), BLAISE] });
  expect(assents.state.last).toMatchObject({ kind: "given", name: "Ada Example" });
  expect(draftOf(assents.state, APPROVAL)).toMatchObject({ as: null, note: "but for the title" });
});

test("nobody is asked in the name of a person the engine does not list for it", async () => {
  const { assents } = await read();
  assents.fill(RULE.id, { as: BLAISE.as, note: "" });
  expect(askedOf(assents.state, RULE.id)).toBeNull();
  assents.fill(APPROVAL, { as: null, note: "" });
  expect(askedOf(assents.state, APPROVAL)).toBeNull();
  assents.fill("G9/not-there", { as: ADA.as, note: "" });
  expect(assents.state.drafts).not.toHaveProperty("G9/not-there");
});

test("one is given at a time, and what is typed meanwhile stays", async () => {
  const { jobs, assents, ends, says } = await read();
  presses(assents, APPROVAL);
  const { length } = jobs;
  presses(assents, RULE.id);
  void assents.look();
  expect(jobs).toHaveLength(length);
  assents.fill(APPROVAL, { as: BLAISE.as, note: "" });
  await ends(done());
  await says({ ...NOBODY, authors: [approved(ADA), BLAISE] });
  expect(draftOf(assents.state, APPROVAL).as).toBe(BLAISE.as);
});

test("what was said of the last one goes once what it is of has changed, and not before", async () => {
  const { open, assents, ends, says } = await read();
  presses(assents, APPROVAL);
  await ends(done());
  const after = { ...NOBODY, authors: [approved(ADA), BLAISE] };
  await says(after);
  // The file it wrote is a change of the files.
  await open.becomes({ changes: 1 });
  await says(after);
  expect(assents.state.last).toMatchObject({ kind: "given" });
  await open.becomes({ changes: 2 });
  await says({ ...after, fingerprint: OTHER });
  expect(assents.state.last).toBeNull();
});

test("the line is done once every author approved and all is signed, and no sooner", async () => {
  const stands = async (approvals: Approving, signOffs: Signing) =>
    standingOf((await read(approvals, signOffs)).assents.state);
  const sign_offs = [signed(RULE)];
  const counted = { authors: 2, approved: 2, toSign: 1, signed: 1 };
  expect(await stands(ALL, { ...NONE_TO_SIGN, sign_offs })).toEqual({ kind: "done", ...counted });
  expect(await stands(ALL, WITH_RULE)).toEqual({ kind: "left", ...counted, signed: 0 });
  expect(await stands(ALL, { ...NONE_TO_SIGN, sign_offs: [...sign_offs, DOUBT] })).toMatchObject({
    ...{ kind: "left", toSign: 2, signed: 1 },
  });
  expect(await stands({ ...NOBODY, authors: [approved(ADA), BLAISE] }, NONE_TO_SIGN)).toEqual({
    ...{ kind: "left", authors: 2, approved: 1, toSign: 0, signed: 0 },
  });
  expect(await stands({ ...NOBODY, authors: [] }, NONE_TO_SIGN)).toMatchObject({ kind: "left" });
});

test("nothing is done while an agent's tool is at work, and what is given says beside its button that it waits", async () => {
  const { state } = (await read(ALL, NONE_TO_SIGN)).assents;
  const waiting = { kind: "waiting", waitsFor: "bind" };
  for (const doing of [null, "reading"] as const) {
    expect(standingOf({ ...state, doing, waitsFor: "bind" })).toEqual(waiting);
  }
  expect(standingOf({ ...state, doing: "writing", waitsFor: "bind" })).toMatchObject({
    kind: "done",
  });
});

test("before the engine has said both, nothing is said to be done", async () => {
  const { turns, ends } = engine();
  const assents = new Assents(turns).of(ROOT);
  expect(standingOf(assents.state)).toEqual({ kind: "unknown" });
  assents.enter(project());
  expect(standingOf(assents.state)).toEqual({ kind: "reading" });
  await ends(saysApprovals(ALL));
  expect(standingOf(assents.state)).toEqual({ kind: "reading" });
});
