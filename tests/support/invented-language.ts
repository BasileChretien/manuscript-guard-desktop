// A language nobody speaks: each string of the catalogue between marks. A screen drawn in it that
// shows a word without them has a word that no translator will ever see.

import { catalogue, i18n } from "../../src/i18n/index.ts";

export const INVENTED = "en-XA";
export const foreign = (text: string) => `⟦${text}⟧`;

type Tree = { [key: string]: string | Tree };

function inventedFrom(tree: Tree): Tree {
  return Object.fromEntries(
    Object.entries(tree).map(([key, value]) => [
      key,
      typeof value === "string" ? foreign(value) : inventedFrom(value),
    ]),
  );
}

i18n.addResourceBundle(INVENTED, "app", inventedFrom(catalogue));

const SPOKEN = ["aria-label", "aria-description", "aria-valuetext", "title", "alt", "placeholder"];

/** The words of `root` that are neither from the catalogue nor marked as the engine's, nor typed by
 * the person in a field. */
export function notTranslated(root: Element): string[] {
  const found: string[] = [];
  const look = (text: string | null) => {
    const said = text?.trim() ?? "";
    if (/\p{L}/u.test(said) && !(said.startsWith("⟦") && said.endsWith("⟧"))) found.push(said);
  };
  for (const element of [root, ...root.querySelectorAll("*")]) {
    // The second is a list React Aria keeps for the browser, which nobody sees or hears.
    if (element.closest("[data-from], textarea, [aria-hidden=true] select")) continue;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) look(node.textContent);
    }
    for (const name of SPOKEN) look(element.getAttribute(name));
  }
  return found;
}
