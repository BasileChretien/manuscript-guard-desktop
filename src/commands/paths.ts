// Paths as a person gives them: typed, chosen, or pasted.

/** The path that is meant. "Copy as path" of Windows puts quotation marks around it, and no path of
 * Windows holds one. */
export function pathFrom(text: string): string {
  const plain = text.trim();
  return /^"[^"]*"$/.test(plain) ? plain.slice(1, -1).trim() : plain;
}

/** Whether this computer has drives. On one that does, a path that begins with a single `/` is in
 * whichever drive a program happens to work. */
const HAS_DRIVES = /windows/i.test(globalThis.navigator?.userAgent ?? "");

/** The folder a file or a folder is in, or the path itself where that is a whole drive or share.
 * `null` where the path begins at none of these, nor at the `/` of a computer that has no drives, and
 * so does not say where it is. */
export function folderOf(path: string, drives = HAS_DRIVES): string | null {
  const whole = /^([a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(path) || (!drives && path.startsWith("/"));
  if (!whole) return null;
  const plain = path.replace(/[\\/]+$/, "");
  const folder = plain.slice(0, Math.max(lastSlash(plain), 0));
  if (/^[a-z]:$/i.test(plain) || /^[a-z]:$/i.test(folder)) return `${plain.slice(0, 2)}\\`;
  if (folder === "") return "/";
  return /^[\\/]{2}[^\\/]*$/.test(folder) ? plain : folder;
}

const OF_WINDOWS = /^([a-z]:|[\\/]{2})/i;

/** A path as Windows shows it. The engine gives some with `/`. */
export const shown = (path: string): string =>
  OF_WINDOWS.test(path) ? path.replaceAll("/", "\\") : path;

/** A path from this folder, as Windows shows it where the folder is on one of its drives. */
export const shownIn = (folder: string, file: string): string =>
  OF_WINDOWS.test(folder) ? file.replaceAll("/", "\\") : file;

/** A path as it can be held to another. Windows takes capitals and small letters for the same. */
function plain(path: string): string {
  const bare = shown(path).replace(/(?<=.)[\\/]+$/, "");
  return OF_WINDOWS.test(path) ? bare.toLowerCase() : bare;
}

/** Whether two paths are written for the same folder. */
export const samePath = (one: string, other: string): boolean => plain(one) === plain(other);

/** Whether a path is written for this folder, or for something in it. */
export function isWithin(path: string, folder: string): boolean {
  const slash = OF_WINDOWS.test(folder) ? "\\" : "/";
  const whole = plain(folder);
  return plain(path) === whole || plain(path).startsWith(whole === slash ? whole : whole + slash);
}

/** What a file or a folder is called. */
export function calledIn(path: string): string {
  const plain = path.replace(/[\\/]+$/, "");
  return plain.slice(lastSlash(plain) + 1);
}

/** What a paper is called, without the ending of its file. A dot in the name of a folder begins none. */
export const nameOf = (path: string): string =>
  calledIn(path).replace(/(?<=.)\.(docx|pdf|tex|md)$/i, "");

const lastSlash = (path: string) => Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));

/** The whole path of a file that is named from a folder. */
export const inFolder = (folder: string, file: string): string =>
  shown(`${folder.replace(/[\\/]+$/, "")}/${file}`);

/** The address of a file, as programs give it to each other. One on another computer has that
 * computer's name where a web page has its site's. */
export function fileUri(path: string): string {
  const parts = path.replaceAll("\\", "/").split("/");
  const isAway = path.startsWith("\\\\");
  // A drive keeps its colon.
  const [first = "", ...others] = isAway ? parts.slice(2) : parts;
  const rest = others.map((one) => encodeURIComponent(one.toWellFormed())).join("/");
  return `file://${isAway || first === "" ? "" : "/"}${first}/${rest}`;
}
