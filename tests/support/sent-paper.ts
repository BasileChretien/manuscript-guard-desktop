// A paper as a journal received it, and the publisher's proof of it with something wrong: a digit, a name
// that is left out, and a word a copy-editor changed. All of it is invented. The Word file is made by
// hand, since GitHub's computers have no pandoc.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { python, readyPaper } from "./ready-paper.ts";

const SENT = [
  "An invented paper",
  "Ada Example",
  "An invented department, Nowhere, Japan",
  "Correspondence: ada@invalid.example",
  "Abstract",
  "We counted people who do not exist.",
  "Introduction",
  "Nobody had counted them, and there was no reason to. An invented register names each of them once.",
  "Methods",
  "We took the mean of their ages, and the range of it.",
  "Results",
  "The mean age was 63.4 years, and the oldest was 91 years old.",
  "Discussion",
  "They are not old. They were never born, so nobody can say how they came to be as old as that.",
];

const WORD = `import sys, zipfile
from xml.sax.saxutils import escape
path, *said = sys.argv[1:]
OFFICE = "http://schemas.openxmlformats.org/"
W = OFFICE + "wordprocessingml/2006/main"
MADE_OF = "application/vnd.openxmlformats-"
TYPES = (f'<Types xmlns="{OFFICE}package/2006/content-types"><Default Extension="rels" '
         f'ContentType="{MADE_OF}package.relationships+xml"/><Override PartName="/word/document.xml" '
         f'ContentType="{MADE_OF}officedocument.wordprocessingml.document.main+xml"/></Types>')
RELATED = (f'<Relationships xmlns="{OFFICE}package/2006/relationships"><Relationship Id="r1" '
           f'Type="{OFFICE}officeDocument/2006/relationships/officeDocument" '
           'Target="word/document.xml"/></Relationships>')
body = "".join(f"<w:p><w:r><w:t>{escape(one)}</w:t></w:r></w:p>" for one in said)
with zipfile.ZipFile(path, "w") as word:
    word.writestr("[Content_Types].xml", TYPES)
    word.writestr("_rels/.rels", RELATED)
    word.writestr("word/document.xml", f'<w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>')
`;

/** Makes the paper in this folder, and beside it, in `away`, the files that came and went. */
export async function sentPaper(folder: string, away: string) {
  await readyPaper(folder);
  const files = {
    sent: join(away, "sent.docx"),
    clean: join(away, "校正 1.txt"),
    wrong: join(away, "校正 2.txt"),
    other: join(away, "another.txt"),
  };
  await python(["-c", WORD, files.sent, ...SENT]);
  const wrong = SENT.filter((one) => one !== "Ada Example").map((one) =>
    one.replace("63.4", "64.3").replace("was no reason", "is no reason"),
  );
  writeFileSync(files.clean, SENT.join("\n\n"));
  writeFileSync(files.wrong, wrong.join("\n\n"));
  writeFileSync(files.other, "A text of something else altogether, about ships and harbours.\n");
  return files;
}
