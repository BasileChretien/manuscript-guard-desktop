// What the review panel needs beside the engine's commands: where the app keeps what is typed, the paper's
// text, and an editor to read it in.

import type { Panel } from "../../src/panel/panel.ts";
import { StandInStore } from "./letters.ts";
import { wordingParts } from "./wordings.ts";
import { editors, StandInTexts } from "./writing.ts";

export type Parts = ConstructorParameters<typeof Panel>[2];

export const panelParts = (given: Partial<Parts> = {}): Parts => ({
  answers: new StandInStore(),
  reading: { text: new StandInTexts().text, edit: editors().edit, store: new StandInStore() },
  wordings: wordingParts().parts,
  ...given,
});
