import assert from "node:assert/strict";
import axe from "axe-core";
import type { Page } from "playwright-core";

/** Holds what is on the screen to the rules by which everyone can read it, in light and in dark. */
export async function readable(page: Page, what: string): Promise<void> {
  await page.evaluate(axe.source);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const found = (await page.evaluate("axe.run()")) as axe.AxeResults;
    const said: [string, string[]][] = [];
    for (const { id, nodes } of found.violations) {
      const meant: string[] = [];
      for (const node of nodes) if (!(await isText(page, id, node))) meant.push(node.html);
      if (meant.length > 0) said.push([id, meant]);
    }
    assert.deepEqual(said, [], `${what}, in ${colorScheme}`);
  }
}

/** Whether this is only a long text to type in. axe asks of what scrolls that the keyboard can come to it or
 * into it, and does not count a text that is `contenteditable`, where it can. */
async function isText(page: Page, rule: string, { target }: axe.NodeResult): Promise<boolean> {
  if (rule !== "scrollable-region-focusable") return false;
  // Of what is in a shadow root, axe names the root's host first.
  const scrolls = page.locator([target[0] ?? []].flat().join(" "));
  const text = scrolls.locator('[contenteditable="true"]');
  return (await text.count()) > 0;
}

/** Holds the page to the width of its window, so that nobody has to scroll sideways to read a line. */
export async function fits(page: Page, width: number, what: string): Promise<void> {
  const [wide, over] = await page.evaluate((width) => {
    const beyond = (one: Element) => one.getBoundingClientRect().right > width;
    const found = [...document.querySelectorAll("body *")].filter(beyond);
    const said = found.map((one) => `${one.tagName}: ${one.textContent?.slice(0, 200)}`);
    return [document.documentElement.scrollWidth, said] as const;
  }, width);
  assert.ok(wide <= width, `${what} is ${wide} wide, for ${over.join("\n")}`);
}
