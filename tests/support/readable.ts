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
