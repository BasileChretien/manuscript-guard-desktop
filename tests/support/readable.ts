import assert from "node:assert/strict";
import axe from "axe-core";
import type { Page } from "playwright-core";

/** Holds what is on the screen to the rules by which everyone can read it, in light and in dark. */
export async function readable(page: Page, what: string): Promise<void> {
  await page.evaluate(axe.source);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const found = (await page.evaluate("axe.run()")) as axe.AxeResults;
    const said = found.violations.map((one) => [one.id, one.nodes.map((node) => node.html)]);
    assert.deepEqual(said, [], `${what}, in ${colorScheme}`);
  }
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
