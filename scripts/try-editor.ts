// The editor on a page of its own, for whoever tries it by hand: `npm run try:editor`, then the address
// it says, in Edge. Add `?format=latex` for LaTeX. It is what no test can stand in for: a person's own
// input method, and a screen reader read aloud.

import { serveEditor } from "../tests/support/editor-page.ts";

const PORT = 4173;

const { address } = await serveEditor(PORT);
console.log(`The editor is at ${address}page.html (and with ?format=latex). Ctrl+C ends it.`);
