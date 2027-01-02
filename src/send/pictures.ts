// The files of a figure: which of them the window draws, and which Windows opens in another program.

import type { Figure } from "./told-figures.ts";

const endingOf = (file: string): string => file.split(".").at(-1)?.toLowerCase() ?? "";

/** What the window draws, by how the file ends (`DRAWN` in src-tauri/src/pictures.rs). */
const DRAWN: Readonly<Partial<Record<string, string>>> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
/** What is opened in its own program (`OPENED` in src-tauri/src/documents.rs). */
const OPENED: readonly string[] = ["pdf", "png", "jpg", "jpeg", "webp", "tif", "tiff"];

export const typeOf = (file: string): string | null => DRAWN[endingOf(file)] ?? null;
export const isOpened = (file: string): boolean => OPENED.includes(endingOf(file));

/** The file of the figure that is drawn: the one the engine names, or another where the window draws no
 * such file, or `null` where it draws none of them. */
export const drawnOf = ({ file, files }: Figure): string | null =>
  [file, ...files].find((one) => typeOf(one) !== null) ?? null;
