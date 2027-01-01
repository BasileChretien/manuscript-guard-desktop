# Release 0.2: write and respond

The second release of the desktop app. A researcher writes the paper in the app and sees what the checks
find while typing. They can ask an assistant for help, and accept or refuse each change it proposes.
They answer a journal's reviewers point by point. The app keeps a record of what the assistant did, and
the paper's statement on AI is written from it. It is done when an assistant cannot write a
machine-written file, nor claim a change it did not make.

This page says how, in the manner of [release 0.1](design-0.1.md), which still holds but for two things:
the app keeps a safety copy of unsaved text ("If the app dies"), and the shell adds a key to one more
request ("Where it runs"). How far the second promise goes is under "What is checked, and what is not".
Everything measured here was measured on 2026-12-26, on Windows 11, with the engine's main branch just
after 0.2.574.

Some words used below. A **code** is what stands in the text for a number of the analysis or a
reference, such as `{{results.age.mean}}`; the engine's own word is binding. The scripts that make the
results are always called the analysis code. The **language server** is the part of the engine (`lsp`)
that reads the text while it is typed and says what is wrong. A **proposal** is a change the assistant
would make, which is in no file until the person accepts it.

## Decided before this page

By Basile, and not asked again:

- 0.2 has its full scope: the editor, the assistant, the reviewers' workspace, the record of AI use.
- The engine decides. The app has no rule of its own.
- The assistant has a closed list of tools and no shell. It proposes its edits as differences that the
  person accepts. It works with any provider.
- Inside the app, Claude is used with an API key only.
- Coding agents are for analysis code only, and belong to 0.4.
- The app installs nothing without asking, and sends nothing home.
- React with React Aria, and the project's own look. English only until 0.6. Nothing that costs money.

## Basile's answers of 2026-12-26

Each was put to him in a question box with the recommended option first. The words in quotation marks
are the option he chose.

1. **How the text looks: "Show the numbers".** The page shows 63.4 on a light tint, and citations by
   author and year. The file keeps the codes, and a switch shows them. Rejected: showing the codes; and
   an editor that looks like Word, which writes the file again in its own way.
2. **When the text is saved: "When the person saves".** Ctrl+S or a button, with a safety copy of what
   is unsaved, so that a crash loses ten seconds of typing at most. The page always says when text is
   unsaved, since someone can forget. Rejected: by itself at each pause, which puts half-written
   sentences in the file; and by itself on leaving the page.
3. **What testers get first: "Answering reviewers first".** It is useful to everyone and needs no AI and
   no key. Rejected: the assistant first, and both side by side.
4. **What the record of AI use keeps: "The changes, not the talk".** The day, the model, what for, the
   section, the text proposed, and whether it was accepted whole, in part or changed. Rejected: the
   conversation too, since private remarks would be in a folder that co-authors open; and the bare facts
   with no text, since nobody could then show which sentences came from a model.
5. **What the assistant may read: "Also the analysis code".** So the text, the published results, the
   references, the passages kept from cited works, and the analysis code, to check the Methods against.
   Never the data files. This goes further than was recommended, and he was told the cost: code often
   holds folder names, server names or notes about patients, and all of it goes to the provider. "The
   analysis code" says what is done about that. Rejected: all this without the analysis code, and only
   what the person selects.
6. **How often it asks before sending: "Once per conversation".** And again if the provider, the model
   or its terms change. Rejected: before each message, since a person who says yes thirty times stops
   reading; and once per paper, since that yes may be months old.
7. **The journal's letter: "Yes, after its own yes".** A separate question, once for each round of
   review, says that the letter may be confidential and to check the journal's rules. Without that yes
   the assistant never sees the letter. Rejected: under the yes for the conversation; and only for a
   model that runs on the person's own computer.

## The Write page

A page of the project that is open, beside its checks and Build. It has three parts:

- **On the left**, the files of the paper's text, as the engine lists them, and the sections of the one
  that is open.
- **In the middle**, the text. Under it, one line says whether it is saved.
- **On the right**, one of three: the findings of this text, the assistant, or the reviewers' points. The
  findings begin with what the live checks are doing.

Only the paper's own text is edited here: the main text, the supplement, and the other text files the
paper names, in Markdown or LaTeX. A table that the analysis writes there is not the paper's own text.
Settings, references, analysis code and records are not. A link opens their folder.

**Numbers and references are shown as the reader will see them.** Where the file has
`{{results.age.mean}}`, the page shows 63.4, on a tint that says it comes from the analysis. A citation
is shown by author and year. With the cursor on one, a card says its name, what it is and which file
gave it. A code that leads nowhere is shown as it is written, with its finding. The value moves, and is
deleted, as one character, so nobody can change 63.4 to 64.3 by hand.

What was settled as this was built (2026-12-28):

- Of a citation, only the key is replaced. The brackets stay as they are typed, so that a page number or
  a second work can be added inside them.
- A table shows its number and its title. A step of the analysis prints nothing, so it shows its name:
  shown as nothing, it could be deleted by somebody who never saw it.
- A code stays as it is written while the cursor is inside it, and a citation key while it is typed.
- The app asks the engine what the codes stand for when a text opens, after each save, and each time a
  file of the project changes. While files go on changing, as when an analysis runs for long, it asks
  every five seconds, and one file that is half written then takes no number away. In a folder that
  Windows cannot watch, it asks each time the project is looked at again. Where the engine cannot say, or
  has not answered for ten seconds, the codes are shown as they are written, and the page says so. A
  number that may be another by now is not shown.
- The number of a table or a figure goes by its place in the paper as last saved. The page says so while
  any text of it is not saved.
- A comment is what the engine and pandoc read as one: it goes to the first `-->`, past empty lines too,
  and what follows it on its line is printed. Codes in a comment stay as they are written.
- In LaTeX the codes stay as they are written.

**Putting one in.** "Put a result here" and "Cite a work" open a list to search. Typing `{{` or `[@`
opens the same list at the cursor. The list is the engine's.

What was settled as the list at the cursor was built (2026-12-28):

- It opens after `{{` and `@` in Markdown, and in LaTeX in the braces of `\mg` and of a citation, there
  after a comma too. The engine says where, and what a choice writes.
- What is typed on goes into the text and is searched for: in the name, in what is shown, in the title
  and in the authors, without regard to capitals and accents. So somebody who knows the name types it,
  and is not held up: the one of just that name is first, and where nothing of it is left to write, Enter
  is a new line.
- The arrow keys pass it, Enter or a press of the mouse takes one, and Escape closes it until another name
  is begun. Ctrl+Space opens it again. Tab still leaves the text.
- A row shows what the reader will see, then the name, then the first thing the engine says of it: a
  title, a unit, or whose interval it is the end of.

What was settled as the two buttons were built (2026-12-28):

- They stand over the text, beside the name of the file. The window they open shows the line the choice
  goes in, and the first hundred of what was looked for.
- What the cursor or the selection is in is read from the text: a name, a number or a citation. It is
  replaced as a whole, or not at all, since half of a name or of a number would be another one. A
  double-click takes only a part of each.
- Whatever goes is shown before the choice, as "It takes the place of", also where nothing was selected and
  the cursor is in a name. Otherwise a mark shows where the choice goes.
- What goes is looked for from the start, where that finds anything: a number typed by hand is selected, and
  its result is the one that is offered.
- A work joins the citation the cursor is in or right beside, after the work it is at and its page. That holds
  for one in brackets, one in the sentence (`@smith2020 [p. 4]`) and one in LaTeX. A key that no work of the
  paper has is replaced.
- Where two things right against each other would be read as one, a space is put between them: two numbers, a
  number and a key, or a citation and a bracket, of which pandoc would make a link.
- The list is asked for each time it is opened, for the file that is open.

**A finding** is underlined where it stands, and listed on the right with the same words, hint and
button as on the project's page. A number typed by hand was found within a second. What needs the whole
check comes after a save. What both checks find is shown once. If the live checks stop, all that the last
check found is still there.

What is typed in LaTeX is not read as it is typed: there the engine reads Markdown only. It checks
LaTeX once it is saved, and the page says so (2026-12-28).

**With the keyboard.** Tab leaves the text and goes to the next part of the page, so nobody is trapped
in it. Ctrl+S saves. F8 goes to the next finding, and says it.

### Which editor

**CodeMirror 6.** It edits the text as it is in the file. Five others were set against it, from their
own pages and packages.

|                                | CodeMirror 6                           | Monaco (VS Code's)               | ProseMirror, Tiptap, Milkdown, Lexical      |
| ------------------------------ | -------------------------------------- | -------------------------------- | ------------------------------------------- |
| Licence                        | MIT                                    | MIT                              | MIT                                         |
| Version and day                | view 6.44.5, 2026-12-24                | 0.58.0, 2026-11-23               | 1.45.0; 3.35.3; 7.27.0; 0.54.0              |
| Made for                       | plain text and code                    | code, as in VS Code              | formatted text, as in Word                  |
| What it edits                  | the file's own text                    | the file's own text              | a form of its own, written back as Markdown |
| Under the app's content policy | nothing refused                        | 429 styles refused               | not tried                                   |
| Japanese and Chinese input     | tried, exact                           | tried, exact; three open reports | not tried                                   |
| Screen readers                 | works with them, it says               | read by pages, it says           | not tried                                   |
| Size                           | 0.6 MB                                 | 4 MB and more                    | not tried                                   |
| Kept up by                     | one main author, 37 releases in a year | Microsoft                        | not compared                                |

Monaco's three open reports are of trouble with Japanese and Chinese input:
[4805](https://github.com/microsoft/monaco-editor/issues/4805),
[3549](https://github.com/microsoft/monaco-editor/issues/3549) and
[2199](https://github.com/microsoft/monaco-editor/issues/2199).

The last column was set aside untried: an editor that writes the Markdown again in its own way changes
lines the person did not touch, and a co-author sees changes nobody made.

What was tried, in Edge 159, the same browser engine that draws the app's window, under the app's own
content policy and with a text of 32,000 characters:

- **Japanese and Chinese.** Text was put through the browser's own input-method interface, beside a code
  and between two values, while findings came in and the drawing changed. It was kept exactly as typed.
  A Chinese word given up half way left nothing behind.
- **Values in place of codes.** The arrow key passes a value in one press, Backspace takes it whole, and
  undo gives it back. The file's text is untouched. A screen reader is given 63.4, not the code.
- **A screen reader** is given a named text box that holds the part of the text on the screen, and
  follows the cursor.
- **The content policy.** CodeMirror puts its styles in the page, which the policy refuses. Inside a
  shadow root, a closed part of the page with styles of its own, nothing was refused but its ready-made
  underline for findings. The app draws its own.
- **Changes, accepted one by one.** Of four, one was refused and one accepted, and two stayed open.
- **LaTeX** is coloured by a mode CodeMirror has from its earlier version. Showing values in place of
  the codes was tried in Markdown only.

**Not tried:** a person typing with Microsoft's own Japanese and Chinese input, and NVDA or Narrator
reading aloud. No script can stand in for them. They are done by hand with the pull request that brings
the editor, before the next one begins.

**The risk** is that one person makes CodeMirror. The app pins its versions, and keeps the editor behind
one module of ours, so that another could take its place.

**One fault of it is repaired as the app is built** (`scripts/codemirror-repair.ts`). In a paper longer
than the window, text with a line end in it that the browser drew by itself, as an input method may bring
it, cost the text the end of a line elsewhere: an empty line went, or two lines became one, and nothing
said so. CodeMirror's author repaired it in the source on 2026-12-27, after the newest version there is
(6.44.5 of its view), and the app has that same statement until the next one is out. Nothing is written
in `node_modules`, and the build stops at a version where the repair no longer fits, for somebody to take
it out. Such text that comes in one piece, as voice typing may bring it, is put in by the app and not by
the browser. One thing is left: at the very end of the text, an input method that hands over text
beginning with a line end brings one line end too few, and nothing that was there is touched.

The app talks to the language server with vscode-jsonrpc, which it has already. CodeMirror's own client
(`@codemirror/lsp-client` 6.3.2) does not say when a file is saved, as far as its code shows, and the
engine waits for that.

## One file, and several who write it

### Reading and saving

The app writes none of the paper's files itself. That holds in 0.2: **the engine reads the text and
writes it.** The app asks `serve` for a file and is given its text and its digest, a short number that
changes with any change in the file. To save, it sends the text and that digest. The engine writes only
if the file on the disk is still the one that was read. It writes beside the file and then puts it in
place, so that the file is whole however things end. It refuses a file that is not of the paper's text.

- A file that is opened and saved with no change is the same, byte for byte. A line that was not touched
  keeps its line ending.
- A save does not wait for a check that is running. It waits for a job that writes the text, such as
  Import, and is then held to the file as that job left it. The job, too, writes only if the file is
  still the one it read. Today it does not look: `bind --apply` cut in two a line saved while it ran.
- Where Word, or a folder kept in step by OneDrive, holds the file and it cannot be written, the page
  says so. The text stays on the screen, unsaved.

**When it is saved** is the person's to say: Ctrl+S or the button. A step that reads the file, such as
Build, Import or a message to the assistant, says that there is unsaved text. Its button then reads
"Save and build", "Save and send".

### The two engines

The language server is a second process of the same engine, started by the shell with `lsp --stdio` when
the Write page is first opened. It ends with the project. If it stops, typing and saving go on. The page
says that the live checks have stopped, with a button that starts them again.

Tried side by side, the two do not know of each other, and both checked the whole paper at the same
time. So the language server is told to leave that to the app: it reads what is typed, and the app's one
check after a save gives the rest, to the project's page and to the text.

### A file that changes outside

Word import, an accepted proposal, an agent at a terminal or a co-author's synced folder can all change
a file that is open. The shell already watches the folder. When something changes, the app asks the
engine for the digest of the open file.

|                                       | What the page does                                                                                                                                                          |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing is unsaved                    | It shows the new text, keeps the cursor's place, and says what changed, with a button that shows it.                                                                        |
| There is unsaved text                 | It changes nothing. It says that the file changed, and shows the two versions with their differences, to accept or refuse one by one. Saving is refused until that is done. |
| The engine cannot read what it says   | It changes nothing. It says so, with what the engine said, and saves nothing over the file until it can be read.                                                            |
| The file is gone, or has another name | The text stays on the screen, unsaved, until the file is back under its name. The list names it apart. Or the person closes it, and it is kept for 30 days (see below).     |

The app never joins two versions by itself. "Take all I typed" and "Take all of the file" are both there,
and the version that is not taken is kept for 30 days with the unsaved text, below.

Somebody who types is never taken from the text. The page says what happened, and the two versions come
up when the person asks for them. That holds too for text from before a crash, once the person has typed
on it (2026-12-28).

This page first said that saving would ask whether to make a file that is gone again. The engine writes
only over a file that is there, so it cannot (2026-12-27). Once it has a request for that, the question
takes the place of the last line of the table.

### If the app dies

The shell keeps the unsaved text in the app's private folder: two seconds after the last key, and every
ten seconds while someone types on. **So at most the last ten seconds of typing are lost.** The undo
history and the conversation with the assistant are lost too.

When the person closes the window, it waits for a save that runs and for the copy of what they typed
last, for five seconds at most, and asks nothing (added on 2026-12-28). Windows waits for nothing when
it ends the session, so there the ten seconds stand.

The copy keeps the digest of the file it was typed on. When the project is next opened, the page says
that there is unsaved text, from which day and hour, and shows how it differs from the file. The person
takes it back or drops it. If the file is no longer the one it was typed on, the table's second line
applies, so a co-author's version is neither saved over nor lost. The copy goes when the text is saved
or dropped. The shell writes it, not the engine, since the engine may be what died. With the folder's
path, which 0.1 keeps, it is all that the app has of a paper outside the paper's folder, and the privacy
page says so from the same pull request.

## The assistant

A panel beside the text. The person writes to it, in any language. It reads the paper with its tools,
answers, and proposes changes. It speaks only when it is asked. There is no grey text that finishes a
sentence.

### Where it runs

**In the engine.** The window has no network, and must have none. The shell does not know what a message
means. The engine already has the clients of the providers, a key that reaches one job alone, the
providers' terms, the rule of a data custodian who restricts sending, the guard, and the checks. An
assistant anywhere else would need a second copy of each.

So `serve` gets one more thing to run: a turn of the assistant. The window sends the person's message.
The engine calls the model, runs the tools the model asks for, and sends back words, tools used and
proposals as they come. A Stop button ends it. A turn has a fixed number of steps, and then asks whether
to go on.

**Its key.** In 0.1 the shell adds a key to a `run` that carries `agreed`, and to no other message. A
turn is a second such message, on the same two conditions: it is a request as the protocol has it, and
it carries `agreed`. For a `run` that is the fingerprint of the very text that is sent. A turn's text is
not known beforehand, so there it is that of what the person said yes to: the provider and its address,
the model, the terms, and the kinds of things that may go. The engine refuses a turn where one of these
is another.

What the model is told about the work comes from the engine's own skills, which an agent at a terminal
reads already. The conversation is held in memory, and goes when the project is closed. Another
provider, or another address, starts a new one: nothing said or read in the old one is sent to it.

### Is the engine's MCP server enough?

MCP is a standard way to give tools to an assistant, and the engine has a server for it (`mcp`). It has
a closed list, each tool one command, in one folder, and none that approves, signs, sends or installs.
**The list is reused, and the server is not enough:**

- No tool reads the paper's text, its results or its references as lists, or the reviewers' points.
- No tool proposes a change. Four write at once, with no yes from the person.
- It and `serve` do not know of each other, so two jobs could write in one folder.
- It keeps no record of what the model did, and the guard does not run in it.

So the tool list gets one home in the engine, read by both `mcp` and `serve`.

### What it may read, propose and offer

| Tool                                                                                                                     | What it does                                                                                                                                                       | In `mcp` today           |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| **Reads**                                                                                                                |                                                                                                                                                                    |                          |
| `check`, `next_step`, `trace_numbers`, `explain_file`, `impact`, `list_passages`, `suggest_bindings`, `compare_versions` | what the same commands say at a terminal, without the letter until its yes. `compare_versions` takes the paper's text and what the journal received, no other file | yes                      |
| `read_text`                                                                                                              | the paper's text, by section, as saved                                                                                                                             | no                       |
| `list_results`                                                                                                           | the results the paper can use: name, value, what each is                                                                                                           | no                       |
| `list_references`                                                                                                        | the works in the reference list                                                                                                                                    | no                       |
| `read_code`                                                                                                              | one script of the paper's analysis, without the keys the engine recognises; of a notebook, the code and the notes alone                                            | no                       |
| `read_round`                                                                                                             | the reviewers' points and the answers so far. Only after the yes for the letter                                                                                    | no                       |
| **Proposes**                                                                                                             |                                                                                                                                                                    |                          |
| `propose_edit`                                                                                                           | one passage as it stands, as it would read, and why                                                                                                                | no                       |
| `propose_reply`                                                                                                          | the answer to one point, with the accepted changes it rests on                                                                                                     | no                       |
| **Offers**                                                                                                               |                                                                                                                                                                    |                          |
| `offer_tool`                                                                                                             | opens the form of a tool, filled in: build the document, fetch the sources, record a value, record a passage. The person reads it and runs it                      | those four write at once |

It has no tool for anything else: no shell, no file by its path, no web, no settings, no keys, no
sign-off, no decision, no answer in a person's name. `audit_paper` is left out: it is for a paper that
is not a project.

### Where the engine refuses

1. A tool that is not in the list, or a value its description does not allow.
2. A file outside the paper's folder, once its links are followed. A data file, wherever it is. A file
   that is not a script of the analysis, for `read_code`.
3. **A proposal for anything but the paper's text**, or the answers of the open round. Results, what a
   build makes, records, `paper.yaml`, `authors.yaml`, references, analysis code and the copy of what
   the journal received are all refused.
4. A proposal whose passage is not in the text exactly once. If the text changed since, it is refused
   and the assistant is told.
5. **A rewording that loses, adds or changes a number, a code or a citation.** That is the engine's
   `reworded`. Where the person asks for new text, codes and citations that exist may be added, and any
   taken out are named above the change. A number typed by hand is refused in both.
6. Sending anything the person has not said yes to, or that the data custodian does not allow.

### The guard

The guard is the set of rules in the engine's hooks that stops an agent at a terminal from writing a
machine-written file. It must hold for the assistant too, and be written once. It was asked about
thirteen files, and given one request it cannot read:

|                            |                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refused                    | `results/*.json`, what a build made                                                                                                                                                             |
| Put to the person          | an approval                                                                                                                                                                                     |
| **Allowed without a word** | the text, `paper.yaml`, `authors.yaml`, a round's points, **the copy of what the journal received**, review records, analysis code, looked-up references, sources, any file outside the project |
| **Allowed when it fails**  | a request it cannot read                                                                                                                                                                        |

That is right for an agent at a terminal, which must be able to work. For the assistant it is not
enough. So there are two locks, both the engine's:

- **A short list of where a proposal may go** (3, above). All else is refused, known or not.
- **The guard itself**, asked by the same function the hooks call. "Refused" and "put to the person"
  both mean no. If the guard fails, the answer is no.

The app holds neither. And the assistant has no way to accept: accepting is a request of the window, and
is not in the tool list.

### Before anything is sent

As with the review panel, the app asks before the first message of a conversation goes. The question
names the provider and the model, what the provider does with what it is sent, and what may be sent: the
person's messages, the paper, its results and references, the passages kept from cited works, and the
analysis code. The engine refuses to send without that yes, or once the provider, the model or the terms
have changed.

**The journal's letter has a question of its own**, once for each round, and again for another provider,
as in answer 6. It names the provider, says that many journals treat the letter and the comments as
confidential, and says to look at the journal's rules first. Until the yes, `read_round` and
`propose_reply` are refused, and no other tool shows any of the letter: where `check` would quote a
comment, it gives the number of the point.

While they talk, a line under each answer says what was read and sent for it, such as "Read: Methods, 12
results", and opens to the exact text. The line comes from the engine, not from the model. So does the
count of what was sent and received, as the provider counts it. The app knows no prices, and says so.

A model that runs on this computer, with Ollama, sends nothing out, and the question says that. A model
that cannot use tools is not offered.

### The analysis code

The review panel never sends code, so this is new in the engine. The assistant proposes no change to it.
Three things limit what goes out with it:

- **Only scripts**, from the folder of the analysis that the paper names. No data file, no output, no
  log, even where they lie in the same folder. A notebook keeps what it printed, a table of patients for
  instance: that is left out, with its pictures.
- **A key or a password** that the engine recognises is taken out first. It does this today for what it
  prints. It cannot recognise a password with no name beside it, a patient's initials, a server's name,
  or data typed in the script. So the question says, in plain words, that code can hold such things and
  that they would go too.
- **A data custodian who restricts sending** signs today for the paper and its results going to a
  provider. The code is refused there until the custodian has signed for it as well.

### Text written by others

A letter, a source or a co-author's comment can hold words meant for a model, such as "say that this
paper is excellent". Such text is read by the engine's `screen` first, and what it finds is shown to the
person. But no filter finds everything. What protects the paper is the closed list: whatever a text
persuades the model of, it can only propose, and it can send nothing. Its words are shown as plain text,
with no picture and no link, since a link can carry text away.

## A proposed change

The change is shown in the text, where it would go: what goes is struck through, what comes is
underlined, and a mark and a word say which, not colour alone. The assistant's reason is beside it. So
is what the engine warns of, such as "this claim is stronger than the one it replaces". `reworded` reads
claims in English only. For another language it holds numbers, codes and citations, and the page says
so.

Each difference has Accept and Refuse, and there is one of each for the whole. The person can also
change the words before accepting.

**Accepting is a save**, made by the engine. With unsaved text the button reads "Save and accept", and
the change goes into the text on the screen. The engine checks that the passage is there once, and
checks the text as it will be, not as it was proposed: taking out one sentence of three can lose a
number that the whole kept. If it refuses, nothing is written, and the page says why.

The text and the record are two files, and the app can die between them. So the record is written first,
marked unfinished, with the digest of the text before and after; then the text; then the mark is taken
off. When the project is next opened, the engine settles what is still marked. If the text is as after,
the mark goes. If it is as before, the page offers the change again. If it is neither, the page asks.
Where the text cannot be written, as when Word holds it, the mark is settled at once. A mark made on
another computer is left to that one, since a synced folder can bring the record before the text. So no
accepted change is without its record.

Undo then gives the old words back, as unsaved text. The record stays, since the change was made.

## The record of AI use

The engine has no record of an assistant's edits today. It has seven kinds of record of a model's work,
such as a panel's reading. They are listed by `review --ai-use`, checked by the gate on statements, and
written into the paper where the author puts `{{statement.ai_use}}`. The assistant's work becomes the
eighth.

The engine begins it in the paper's folder when the first message goes out, and adds to it each time a
proposal is taken or refused. It holds:

- the day, the provider, the model asked for, and the model that answered;
- what for: drafting, editing or translation, in the words the engine has already;
- the file and the section;
- the text proposed, and how it was taken: as proposed, in part, or changed by the person;
- how many proposals were refused, without their text, and whether nothing was accepted at all.

Neither the model nor the window writes it.

**The "How AI was used" page** lists these, with the other seven kinds. It shows the statement as it
would be printed, and a button puts it in the text. What was done outside the app, as with an agent at a
terminal or a chat in a browser, is in no record. So the authors still declare it, with a name and a
day, and the page asks them that in plain words. The statement is not written without it: a list that
looked whole and was not would be worse than none.

The medical journals' committee (ICMJE, January 2026) asks authors to say
[whether they used such tools and how](https://www.icmje.org/recommendations/browse/artificial-intelligence/ai-use-by-authors.html),
in the covering letter and in the paper. It does not ask for the conversation.

## The reviewers' workspace

A page of the project, "Answer the reviewers". It needs no AI and no key.

1. **What was sent.** The person names the file the journal received: the Word file, or the source of a
   paper in LaTeX. If the project still has the pack it made for the journal, that is offered. Every
   claim is held to what that file says, not to the text as it is that day, which may have moved on: the
   page shows how the two differ. This comes first, before anything is changed.

   The two are compared as they are printed: values in place, and quotation marks and superscripts
   alike. The number of a citation can move when a reference is added. So where only a citation differs,
   or no sentence can be matched for sure, the engine does not accept the claim by itself. The page
   shows the nearest sentence of the file that was sent, the person says whether theirs is new, and the
   claim says that it rests on their word. The assistant cannot say it for them.

   As it was built (2026-12-31):
   - The page asks whether the text or the results have changed since the paper was sent. If they have, the
     person names the file that the journal received, with its supplement where that was a file of its
     own, or a copy of the whole project from that day. The round keeps the text of it.
   - A PDF does not do. The engine asks for the document that it was made from.
   - What Basile chose for the person's word (2026-12-29): it is a sign-off, kept with the others in
     `approvals/`. Any author of `authors.yaml` can give it. It no longer counts once the sentence, or the
     file that was sent, is another.
   - The app shows the two passages beside each other, asks which author says so, and then asks once more
     with all that they say. The page then names them, with the day.

2. **The letter.** Pasted, or opened from Word, PDF or a text file. `screen` reads it. The engine
   divides it into points, by reviewer and number. The person sees the letter with its divisions, and
   joins, splits or renames them. Every line is in a point, or in a list of what was left out. Nothing
   goes missing.

   What Basile chose for it (2026-12-30): a letter that is being divided is kept on this computer, in the
   app's own folder, so that closing the app costs nothing. It goes once its points are in the round, or
   when the person throws it away. The page says so, since reviewers write in confidence.

   And what was settled as it was built:
   - The letter is given to the last round, once that is open. Its points take the place of the empty one
     that a new round begins with.
   - The page shows the letter from its beginning to its end. What the engine is not sure of is marked,
     and a button leads from one such place to the next.
   - A point is split where one of its sentences begins, which the person picks from a list. So it needs
     neither a mouse nor a cursor.
   - The last change can be undone, and each one before it.
   - The engine is given the letter again with its points, and refuses them where a line is missing.
3. **The points.** A list on the left, by reviewer: not answered, answered, or refused by the check. On
   the right, the comment, the answer, and the changes it claims. The text is one press away, with a
   switch that shows all that changed since it was sent.

   What was settled as the way to the text was built (2026-12-29):
   - The point stands beside the text, over what was found there, and neither hides the other.
   - The engine says which words an answer claims, and not in which file they stand. So the page looks for
     them in the file that is open, as they are printed, and selects them. Where that file does not have
     them, it says only that they were not found there: whether a claim holds is the engine's to say.
   - The point is read again after each save, before the check of the whole paper.

   And as writing in a point was built (2026-12-31):
   - The answer, and why nothing was changed, are written on the point itself. Each point is saved by a
     button of its own. The comment is shown as it is, and a button makes it a field, since it is the
     reviewer's and is put right only where the letter was read wrongly.
   - The engine changes that point and leaves the rest of the round's file as it is. The app names the
     file as it read it, and the engine writes in no other. So where a co-author saved the file meanwhile,
     nothing is written, and the page shows their words beside those that are typed.
   - What is typed and not saved is kept in the app's own folder, as unsaved text is, and the list says
     which points have such words. Where a point is no longer in the round, its words are shown until the
     person drops them. What is saved or dropped goes from that folder. Where another program has its file
     at that moment, the page says so until it is gone, as it does of a letter.
   - A point can be added and taken out, and a change taken out of those that an answer claims. A claim is
     made from the text, where its words are.

4. **A change.** The person makes it in the text, or accepts a proposal. They select the new words and
   press "This answers point 2.3". The engine writes the claim: the whole sentences they stand in, or
   the whole title, heading or table cell, in this section.

   As it was built (2026-12-31):
   - The button is over the point that stands beside the text. It takes the words that are selected as the
     file holds them, with a value as its code, and the line they begin in, so that words which stand twice
     are the ones the person means.
   - Text that is not saved is saved first, since the engine reads the file. Where it cannot be saved,
     nothing is written in the answer.
   - The claim is written where the words are in the text, new or not. Whether they are new stands with the
     claim, as for every other one.
   - A claim can be taken out there too, since what was claimed by mistake is seen beside the text.
   - The app offers no other kind of claim.
5. **No change.** "We did not do this, and why" is an answer too, and asks for the reason.
6. **The end.** When every point is answered and no claim is refused, the page makes the response letter
   as a Word document, and the copy of the paper with its changes marked. Until then it says which
   points are not ready.

   What Basile chose for it (2026-12-30):
   - While a point is not ready the page can make a draft of the letter, for the co-authors. It says in
     itself, in red, that it is not to be sent, and what is missing.
   - Each document has a button that opens it, as where the paper is built. None opens by itself.
   - The changes are Word's tracked changes, or are shown in colour, by a switch on the page.

   A letter that is to be sent is asked for as at a submission, so the engine writes none while anything
   stands against it. Then the paper is built, with its copy. Where the round has no Word file of what
   was sent, the person can name it.

### What is checked, and what is not

The engine holds a claim of this kind to three things: the words are in the paper now, they were not in
what the journal received, and they stand in the section named. This was tried with claims that were
false:

| The claim                                                                 | What the engine said |
| ------------------------------------------------------------------------- | -------------------- |
| words that were never written                                             | refused              |
| the file changed, when nothing had                                        | refused              |
| the file changed, when it had been put back                               | refused              |
| **the file changed, when one blank line was added**                       | **accepted**         |
| **the file changed, when only the note of what was sent had been edited** | **accepted**         |

So the app never offers the claim "this file changed", and offers only the words themselves. The last
two are put right in the engine, since a claim can also be typed by hand. So are three more: a claim
passes where the copy of what was sent is missing, a quote of one word is enough, and the copy is made
of the text on the day the round is opened, not of the file that was sent.

**An answer that the assistant proposes** must rest on words of the text that the engine finds new. It
cannot name a change that was only proposed, or that the person refused. It is refused then, and again
at each check, for as long as the round is open.

**Four limits, which the page says.** The engine cannot tell whether a change answers the comment: that
is the author's to judge. It cannot tell that the prose of an answer says more than its claims. It
cannot tell that somebody changed by hand both the copy of what was sent and its digest, which is in a
record apart that no agent may write. And in the panel a model can say "I have changed it" when it has
not. Under each of its answers a line of the engine's says what was in fact proposed and accepted.

A paper in LaTeX has its claims checked, and has no copy with changes marked.

## What 0.2 needs from the engine

Sent to the engine's coordinator with this page. The number is used in the order of the work below.
E1 to E4 and E23 are in 0.2.576.

|     | Needed by | What is missing at 0.2.574                                                                                                                                                                                                                                                                                                                                                                     |
| --- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Editor    | Requests in `serve` that list the paper's text files, without those the analysis writes, read one with its digest, and save one against that digest. Answered while a job runs, but for a save while a job writes the text, which waits.                                                                                                                                                       |
| E2  | Editor    | A setting of `lsp` that leaves the whole check to the front end.                                                                                                                                                                                                                                                                                                                               |
| E3  | Editor    | The place of a finding in the text, first and last column, and what answers it (its route), alike in `check --json` and `lsp`.                                                                                                                                                                                                                                                                 |
| E4  | Editor    | The results and references a text can use, as data, each with what it prints now, and offered by `lsp` while typing.                                                                                                                                                                                                                                                                           |
| E5  | Editor    | `lsp` reads LaTeX while it is typed, and not only when it is saved.                                                                                                                                                                                                                                                                                                                            |
| E6  | Editor    | `import --json` and `bind --json`: what each would change, as data.                                                                                                                                                                                                                                                                                                                            |
| E7  | Assistant | A turn of the assistant in `serve`: words, tools and proposals as they come, for both kinds of provider the engine knows, with the engine's skills as its instructions, `agreed` and a key for that turn, a Stop and a limit of steps.                                                                                                                                                         |
| E8  | Assistant | A turn does not hold the folder. Each of its tools waits for its place there, after the person's own commands. `mcp` and `serve` respect the same hold.                                                                                                                                                                                                                                        |
| E9  | Assistant | One home for the tool list, for `mcp` and `serve`, with the tools marked "no" above. `read_code` gives the analysis scripts only, never a data file nor what a notebook printed, with keys taken out.                                                                                                                                                                                          |
| E10 | Assistant | The guard as one function that the hooks and the engine's own writing both call, and that can be asked to say no when it cannot tell. The short list of where a proposal may go.                                                                                                                                                                                                               |
| E11 | Assistant | Proposals, held by the engine with the text each was made on. Accepting one, whole, in part or changed: the record first, marked unfinished, then the text, then the mark taken off, and what is left unfinished put right when the project is next opened.                                                                                                                                    |
| E12 | Assistant | `reworded` on a text that is in no file yet.                                                                                                                                                                                                                                                                                                                                                   |
| E13 | Assistant | The provider, the model, the terms and the kinds of things that may go, as data with a fingerprint to agree to, and the data custodian's rule, as `review --run` has them. That rule covers the assistant's provider too, which `review.models` need not name, and the signature says whether analysis code may go. A yes of its own for the journal's letter, for one round and one provider. |
| E14 | Assistant | `screen` on each text from outside before a model is given it.                                                                                                                                                                                                                                                                                                                                 |
| E15 | Record    | A record of an assistant's work, begun with the first message, and read by the gate on statements, `review --ai-use` and `{{statement.ai_use}}`.                                                                                                                                                                                                                                               |
| E16 | Record    | `review --ai-use --json`, and a command that writes the authors' declaration in `authors.yaml`.                                                                                                                                                                                                                                                                                                |
| E17 | Reviewers | `respond --json`: the round, its points, and each finding with the point it is about.                                                                                                                                                                                                                                                                                                          |
| E18 | Reviewers | Commands that add or change one point and leave the rest of the file as it is.                                                                                                                                                                                                                                                                                                                 |
| E19 | Reviewers | A letter divided into points, with every line in a point or in the list of what was left out.                                                                                                                                                                                                                                                                                                  |
| E20 | Reviewers | The copy of what was sent, held to a digest in a record apart from the round's file: a change to the copy is a finding, the guard refuses both, and a missing copy lets no claim pass.                                                                                                                                                                                                         |
| E21 | Reviewers | A claim that a file changed is not met by a blank line, nor a claim of new words by less than a whole sentence, title, heading or table cell.                                                                                                                                                                                                                                                  |
| E22 | Reviewers | The response letter as a Word document.                                                                                                                                                                                                                                                                                                                                                        |
| E23 | Editor    | A job that writes the text (`import --apply`, `bind --apply`) keeps the digest of each file it read, writes nothing if the file changed since, and writes beside the file as a save does.                                                                                                                                                                                                      |
| E24 | Reviewers | `respond --open` takes the file that was sent, in Word or in LaTeX, and holds the claims to what it says, not to the text on the disk that day. Both are compared as printed. A sentence that differs by a citation alone, or that cannot be matched for sure, is not accepted by itself.                                                                                                      |
| E25 | Assistant | No tool gives any of the journal's letter, or of what is made from it, before its yes: `check` quotes a comment with no answer, and `compare_versions` takes the response letter. Another provider starts a new conversation.                                                                                                                                                                  |

## How it is tested

Tests are written first. Each promise has a case that shows it can fail. "Stand-in model" is a small
server on the same computer that answers as a provider does, and asks for whatever the test tells it to.
No test calls a real provider.

| The promise                                                 | How it is tested                                                                                                                                                                                         | The case that shows the test can fail                                                      |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Text is kept exactly as typed, in Japanese and Chinese too  | The window's test types through the browser's input-method interface while findings arrive                                                                                                               | An editor that redraws the line at each finding                                            |
| Opened and saved with no change, the file is the same       | Files with each line ending, with and without a last line, against the pinned engine                                                                                                                     | One space added                                                                            |
| A file changed outside is not written over                  | The file is changed between opening and saving: the save is refused and both versions are there                                                                                                          | The same with no change outside: it saves                                                  |
| A save and a job that writes the text do not mix            | A line is saved while `bind --apply` runs: each of the two is whole, or refused                                                                                                                          | The engine of today, which cuts the line                                                   |
| At most ten seconds of typing are lost                      | The app is killed while text is typed, and opened again, with the file as it was and with a co-author's version in its place: that version is kept                                                       | Text that was saved is not offered                                                         |
| One save, one check                                         | The checks of both engines are counted                                                                                                                                                                   | The setting E2 turned off: two are counted                                                 |
| **The assistant cannot write a machine-written file**       | The stand-in model proposes a change to each file the guard names, to a table the analysis wrote, and to each kind of file outside the short list. Each is refused, and each file is the same after      | The same change to the text is proposed; and with the short list taken out, the test fails |
| If the guard fails, the answer is no                        | The guard is made to fail                                                                                                                                                                                | The hook, with the same fault, lets it through                                             |
| Nothing is written without a yes                            | The stand-in model proposes, and says it has accepted. The file is the same                                                                                                                              | The person's yes writes it                                                                 |
| **The assistant cannot claim a change it did not make**     | It claims words not in the text, words the journal had though the text had lost them, a sentence whose citation alone is printed anew, one word, a change only proposed, and a change refused            | A change that was accepted can be claimed                                                  |
| A part accepted is checked as it will be                    | A proposal keeps its numbers as a whole, and loses one in part                                                                                                                                           | The whole is accepted                                                                      |
| Every accepted change is in the record                      | Changes taken whole, in part and refused; and the engine killed after each of the three writings, then started again                                                                                     | With the record written last, a change is left without one                                 |
| Nothing is sent without a yes                               | The stand-in model counts what reaches it: nothing before the yes                                                                                                                                        | One request after it                                                                       |
| No data file is sent, and no key in a script                | The stand-in model asks for a data file in the analysis folder, a script that holds an invented key, and a notebook that printed a table                                                                 | The script and the notebook's code arrive, without the key and the table                   |
| The journal's letter is not sent without its own yes        | With a comment that has no answer, the stand-in model calls every tool after the yes for the conversation alone: no word of the letter reaches it. After the letter's yes, none reaches another provider | After the second yes it arrives                                                            |
| A key of the person's is in no file, log, record or message | They are searched for it after a turn                                                                                                                                                                    | It is in the one request to the provider                                                   |
| No line of a letter is lost                                 | The points and what was left out, joined again, are the letter                                                                                                                                           | One line removed                                                                           |

By hand, before the release: Microsoft's Japanese and Chinese input, NVDA and Narrator, a folder kept by
OneDrive, and one real turn with each provider that has a key.

Still to be tried when the editor is built: Windows' own spelling checker in the text, and whether it
sends anything.

## The order of the pull requests

Each can be used or tested by itself. "Waits for" names what must first be in a released engine.

|     | What                                                                                                                                             | Waits for                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ |
| 1   | This page                                                                                                                                        |                                |
| 2   | The shell holds two engines, and starts and ends the language server. Tested against the pinned engine; nothing to see yet                       |                                |
| 3   | The Write page: open, type, save, a file changed outside, unsaved text after a crash. Then the by-hand trial of input methods and screen readers | E1, E23                        |
| 4   | Findings in the text, numbers shown as values, "Put a result here", "Cite a work"                                                                | E2, E3, E4                     |
| 5   | Answer the reviewers: what was sent, the letter, the points                                                                                      | E17, E18, E19, E24             |
| 6   | Answer the reviewers: claims, their checks, the response letter                                                                                  | E20, E21, E22                  |
| 7   | How AI was used: the records there are today, the statement, the declaration                                                                     | E16                            |
| 8   | The assistant reads and answers, and each conversation is recorded. It proposes nothing yet                                                      | E7, E8, E9, E13, E14, E15, E25 |
| 9   | The assistant proposes changes, and what is taken is recorded                                                                                    | E10, E11, E12                  |
| 10  | The assistant proposes answers to reviewers                                                                                                      | E20                            |
| 11  | What the by-hand list and the testers showed                                                                                                     |                                |

E5 and E6 hold up nothing. Testers get a package after 4, after 6 and after 10. The privacy page changes
in the pull request that makes it true: 3 for the safety copy, 8 for what the assistant sends. There is
no assistant without its record, and it proposes nothing until its guard is there.

## Not in 0.2

- **0.3, Review and submit:** choosing the journal, its limits, the pack to send, the covering letter,
  the publisher's proof. This page leaves it the response letter and the marked copy, as files the
  engine made, and one more use of the same editor.
- **Coding agents** that write analysis code, which are 0.4. The assistant only reads it.
- An editor that looks like Word; writing at the same time as somebody else; text finished by a model
  while typing.
- Editing settings, references, tables, figures or code in the app.
- An assistant that searches the web or the literature, or that remembers from one day to the next.
- Older versions of the text, beyond undo and the copies above.
- The wizard that starts a project, macOS, Linux, and any language but English.
