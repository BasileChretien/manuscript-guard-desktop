// What the page "Send it" says of a paper after the app itself has saved a text of it or built it. A folder
// that nobody can watch, as a drive on the network, says nothing of the first, and none says the second.

import { expect, test } from "vitest";
import { Assents, standingOf } from "../../src/send/assents.ts";
import { standing } from "../../src/send/pack.ts";
import { Packs } from "../../src/send/there.ts";
import { done, engine, project, ROOT } from "../support/ai-use.ts";
import {
  ADA,
  approved,
  BLAISE,
  NOBODY,
  NONE_TO_SIGN,
  OTHER,
  saysApprovals,
  saysSignOffs,
} from "../support/assents.ts";
import { EARLIER, there } from "../support/send.ts";

test("who approved is asked again", async () => {
  const { ends, turns } = engine();
  const open = project();
  const assents = new Assents(turns).of(ROOT);
  assents.enter(open);
  await ends(saysApprovals({ ...NOBODY, authors: [approved(ADA), approved(BLAISE)] }));
  await ends(saysSignOffs(NONE_TO_SIGN));
  expect(standingOf(assents.state)).toMatchObject({ kind: "done", approved: 2 });
  await open.becomes({ own: 1 });
  await ends(saysApprovals({ ...NOBODY, fingerprint: OTHER }));
  await ends(saysSignOffs(NONE_TO_SIGN));
  expect(standingOf(assents.state)).toMatchObject({ kind: "left", approved: 0 });
});

test("which pack is there is asked again, and not said meanwhile", async () => {
  const { ends, turns } = engine();
  const open = project();
  const pack = new Packs(turns).of(ROOT);
  pack.enter(open);
  await ends(done(there()));
  expect(standing(null, pack.state)).toEqual({ kind: "done" });
  await open.becomes({ own: 1 });
  expect(standing(null, pack.state)).toEqual({ kind: "looking" });
  await ends(done(EARLIER));
  expect(standing(null, pack.state).kind).toBe("old");
});

test("what the app finds in the project is no change of it", async () => {
  const { jobs, ends, turns } = engine();
  const open = project();
  const pack = new Packs(turns).of(ROOT);
  pack.enter(open);
  await ends(done(there()));
  await open.becomes({ old: { next: false, check: false }, doing: "check" });
  expect(jobs).toHaveLength(1);
});

test("a pack that was made, and the build that it was made with, are looked at once", async () => {
  const { jobs, ends, turns } = engine();
  const open = project();
  const pack = new Packs(turns).of(ROOT);
  pack.enter(open);
  await ends(done(there()));
  pack.renew(false);
  await open.becomes({ own: 1 });
  await ends(done(there()));
  expect(standing(null, pack.state)).toEqual({ kind: "done" });
  expect(jobs).toHaveLength(2);
});
