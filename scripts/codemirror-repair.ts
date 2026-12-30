// A fault of CodeMirror that lost a line of the paper, put right as the app is built. Nothing is written
// in `node_modules`.
//
// Text that the browser draws by itself, such as what comes from an input method, has CodeMirror read
// the text back from the page. The page has one element for all the lines that are not drawn, and its
// text is taken from the document. Where the last of these lines is empty, as it is between two
// paragraphs, its end was not read, so that the line went from the text, far from where the person was.

import type { Plugin } from "vite";

const NAME = "manuscript-guard:codemirror-repair";
/** The file of `@codemirror/view` that the app is built from. */
const FILE = /[\\/]@codemirror[\\/]view[\\/]dist[\\/]index\.js(?:\?|$)/;

/** How an element whose text is taken from the document is read, in 6.44.5. */
const READS = `                if (fromTile != null) {
                    this.findPointInside(cur, fromTile.length);
                    for (let i = fromTile.iter(); !i.next().done;) {
                        if (i.lineBreak)
                            this.lineBreak();
                        else
                            this.append(i.value);
                    }`;
/** What was left out, which CodeMirror does after any other element. It is put on a line there is
 * already, so that each line of the file keeps its number. */
const AND_ITS_END = " if (tile.breakAfter && !this.isAtDocEnd(cur)) this.lineBreak();";
const THEN = `
                }
                else if (isText(cur)) {`;

/** This code of CodeMirror without the fault. It throws where the fault is not where it was, so that
 * whoever takes another version looks at whether that still needs this. */
export function repaired(code: string): string {
  const around = code.split(READS + THEN);
  if (around.length !== 2) {
    throw new Error(
      "CodeMirror is not the one that scripts/codemirror-repair.ts repairs. See whether this version " +
        "still loses a line (tests/editor, “a paper longer than the window”): take the repair out if it " +
        "does not, and write it anew if it does.",
    );
  }
  return around.join(READS + AND_ITS_END + THEN);
}

/** For the app as it is built, and as `npm run app` serves it. A build that ends without having met
 * CodeMirror fails too: its file has another name then, and nothing was repaired. */
export function codeMirrorRepair(): Plugin {
  let isDone = false;
  let isBuild = false;
  const transform = {
    filter: { id: FILE },
    handler: (code: string) => {
      isDone = true;
      return { code: repaired(code), map: null };
    },
  };
  return {
    name: NAME,
    // Vite makes the libraries ready by themselves before it serves the app, with plugins of their own.
    config: () => ({ optimizeDeps: { rolldownOptions: { plugins: [{ name: NAME, transform }] } } }),
    configResolved: ({ command }) => {
      isBuild = command === "build";
    },
    transform,
    buildEnd(error) {
      if (isBuild && !error && !isDone) this.error("CodeMirror was not found, and not repaired.");
    },
  };
}
