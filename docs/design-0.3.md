# Release 0.3: review and submit

The third release of the desktop app. A researcher has the paper read before it goes out, by AI models or
by people, and answers what they found. Co-authors read it, check it and approve it. The app says what is
left to do for a journal and makes the files to send. And somebody who was asked to review another
person's paper can check it, and it never leaves their computer. It is done when a panel round and a
submission pack are made entirely from the app.

This page says how, in the manner of [release 0.1](design-0.1.md) and [release 0.2](design-0.2.md), which
still hold. What is said here of the engine was tried between 2026-12-28 and 2026-12-30 on copies of its
own worked example, on Windows 11, with its main branch at 0.2.581.

Some words used below. A **round** is one reading of the paper by a **panel**: a few **reviewers**, each
told what to look at. A **reader** is who does the reading, a model or a person. A **finding** of a round is
one thing a reader wrote. The **pack** is the folder of files made for the journal. An **approval** is an
author's word that this version may be sent. A **sign-off** is the word of the one person who may accept
something that the checks cannot settle. A **project** is the folder of a paper that the engine looks
after.

## Decided before this page

By Basile, and not asked again:

- 0.3 has its full scope: the panel, somebody else's paper, the co-authors' reading, the list for a
  journal, approvals and sign-offs.
- The engine decides. The app has no rule of its own.
- Before a paper goes to a model's provider, the app shows what would go and asks. A key is given to that
  one run.
- A co-author reads the paper on a page of their own, which opens in any browser, needs nothing installed
  and sends nothing (2026-12-17).
- Who gives their word is asked each time, and the app remembers nobody for it (2026-12-28, for the
  declaration on AI).
- A missing or an old approval warns, and does not stop the pack. Whether to send without one is for the
  corresponding author.
- A sign-off lapses when what it was given for changes.
- The assistant never approves, signs, sends, installs or submits.
- English only until 0.6. Nothing that costs money.

## Basile's answers of 2026-12-30

Each was put to him in a question box with the recommended option first. The words in quotation marks
are the option he chose. In three he chose otherwise than was recommended, and was told the cost.

1. **What testers get first: "Checking someone's paper".** It is useful to anyone a journal asks for a
   review, needs no key and no project, and the engine has most of it. Rejected: the panel, and the files
   for a journal, which wait for more.
2. **A paper received in confidence: "Only a model on this computer".** One that Ollama runs here, so that
   nothing leaves. The recommendation was no model at all. The cost he was told: more engine work, and many
   journals want to be asked first even then. Rejected too: any model after a warning, since one wrong
   press cannot be undone.
3. **What that model does: "Also draft the report".** It lists its points and writes a first report, which
   the person corrects. The recommendation was the points alone. The cost he was told: many journals
   forbid it, and it is easy to send a judgement that is not one's own. "A model on this computer" says
   what is done about that. Rejected too: a conversation about the paper.
4. **What is kept of such a paper: "A folder for each paper".** The paper, the comments and the report stay
   together for the next round. The recommendation was to keep nothing. The cost he was told: confidential
   papers stay on the computer until somebody deletes them. "Its folder" says what is done about that.
5. **How a co-author who is elsewhere approves: "On their own page".** A button there, which comes back with
   their answers. The name is trusted as an e-mail is. Rejected: the corresponding author noting an e-mail,
   since nothing shows which version was read; and only at a computer that has the project.
6. **The covering letter: "In the app".** Begun with what is known, written as the paper is, with its numbers
   checked. Rejected: Word, where they are not checked; and a reminder alone.
7. **A journal's rules: "A model proposes them".** It reads the journal's page, which is public, and the
   person confirms each rule. The recommendation was to press the right sentence, with no model. The cost he
   was told: it needs a key or a model on the computer, and it can misread. Rejected too: typing the numbers
   alone.
8. **Data and code with a DOI: "Make the file only".** The person puts it on the repository's site. Rejected:
   sending a draft from the app, which would have to keep one more key; and publishing from it, which can
   never be taken back.

## Where it is in the app

The menu does not change. Four places do:

| Place                   | Today                                  | In 0.3                                                                                                  |
| ----------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Audit a paper**, menu | any paper, checked once                | asks first whose paper it is; for somebody else's, also a folder, a revision, a model here and a report |
| **Review panel**, menu  | sends the paper, and stops there       | who reads, what they wrote, the answers, the next round                                                 |
| **Co-authors**, project | nothing; the tools are under All tools | a page for each to read, what came back, their comments                                                 |
| **Send it**, project    | nothing; the tools are under All tools | the journal, what is left, the letter, the approvals, the pack, and later the proof                     |

## Somebody else's paper

A journal sends a paper in confidence. The page "Audit a paper" begins with one question, **"Whose paper is
it?"**: "Mine", or "Somebody else's, sent to me to review". "Mine" gives the page of today. The other gives
this:

| Step                 | What the person does and sees                                                                                                                                                                             | The engine                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1. The paper         | Chooses it or drops it: Word, PDF, LaTeX or Markdown. It is copied to a folder of its own, which the app marks as somebody else's. One line says that it stays on this computer.                          | R2                                           |
| 2. The kind of study | Says whether it is a trial, watches people without a trial, or neither. In the second kind the engine looks for words that claim a cause.                                                                 | `audit --design`                             |
| 3. What was found    | Reads each finding with its page and line. What the engine calls wrong comes first, such as a P value that does not fit its interval. What could not be checked is said too, such as the tables of a PDF. | `audit --json`                               |
| 4. The references    | May have them looked up. This is off, and asked each time. The question says that what is sent can point to the paper, a trial's number most of all.                                                      | `audit --lookup`, `--dry-run` first          |
| 5. The citations     | May have a file made that sets each citation beside its sentence, with room for a judgement.                                                                                                              | `audit --cited`                              |
| 6. A model here      | May have a model on this computer read it. See below.                                                                                                                                                     | R3                                           |
| 7. The report        | Presses "Start my report". It opens in Word, and the person finishes it there.                                                                                                                            | `audit --report-draft`, R1                   |
| 8. When it is back   | Drops the new version, and the authors' letter if there is one. Sees what changed, which findings are new, and where each of their own first comments stands. Whether it was answered is theirs to say.   | `compare` with `--response` and `--comments` |

Steps 2 to 5 and 8 were made first, with files chosen each time. With the folder nothing is chosen twice:
the engine finds the versions, the letter and the comments in it.

**Its folder.** The person says where, and the app remembers it in the list of what was opened last, as it
does a project. It holds the versions of the paper, the letter, their comments, the report, and what a model
wrote. Three things are done about the risk:

- **The folder carries a mark**, and the engine reads it. In a marked folder no provider is ever asked, nor
  the assistant, nor an agent through `mcp`, whatever a setting says.
- **When the review is sent, the app asks to delete it.** The committee of the medical journals' editors says
  that reviewers
  [should delete their copies](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/responsibilities-in-the-submission-and-peer-peview-process.html)
  once their review is in. So "My review is sent" asks: "Delete this paper from your computer?" The other
  choice is "Keep it for the next round", and the folder then says since when it is kept. Deleting is for
  good, since the Windows bin would keep it. So the question names each file that would go, those the person
  put there too.
- **A folder that is copied to the internet is not on this computer alone.** Where OneDrive keeps the place
  that was chosen, the app says so before anything is copied there. It cannot tell this of every such
  program, and says that too.

The engine leaves no other trace. A paper with an invented word was audited and compared, and the word was
in no file but the paper's own.

**A model on this computer.** Off until the person starts it for this paper. The same committee tells
reviewers to ask the journal before they use AI. So the question before it runs says: "Many journals forbid
this, or want to be asked first, even for a model on your own computer. Has this journal allowed it?" It has
no box that is ticked already.

- **Only a model that Ollama says it runs here.** A model that Ollama passes on is refused, and so is any
  other provider, one at `localhost` too, since it can pass a text on. Where Ollama is off, nothing runs. The
  engine asks Ollama this today, for the panel.
- **It gives its points**, each with the words of the paper it is about. They stand apart from the checks,
  under the model's name. A point whose words are not in the paper is set apart, and is in no draft.
- **It drafts the report**: a summary of what the paper claims, then its points, by section. It leaves two
  places empty, for the person: whether the paper should be published, and what they say to the editor alone.
  Each paragraph it wrote is marked as the model's in the Word file. The draft ends with a line for the
  journal, which names the model and says what it did.
- **A paper too long for the model is refused**, and not cut. A small model is often wrong, and the page says
  so where its points begin.

**What stays open.** Somebody can make a project around a paper that is not theirs, with no mark, and send it
to the panel. So the panel's question says: "Never send a paper that a journal gave you to review."

An editor's own report, a journal's rules and the letter back to the authors stay under "More options".

## The review panel

The page has four parts, in the order of the work. Sending is there today and does not change.

**1. Who reads.** The reviewers of this round, each with what they look at, in words the person can change.
The first round starts from the engine's own four, which assume no field; a later one starts from the round
before. A reviewer can be added or taken out. Beside each: which models read it, or which person. For
somebody with no key, all can be people. (`review/panel-N.yaml`, R6)

**2. Send it to be read.** As today: what would go, to whom, how many calls, the terms, the question.
(`review --run`)

**A person reads.** They say who they are and which reviewer they stand for. They read the paper, and for
each thing they find they select the words it is about, say how serious it is, and write it. "I have
finished" files it all at once and seals it, so nobody can soften it later. (`review --record`, `--seal`, R7)

**3. What they wrote.** One list for the round, the serious ones first. Each shows the words of the paper it
is about, who wrote it and as which reviewer, and whether it has an answer. Where two readers or more are
about the same sentence, that is said: it groups places, and says nothing of who is right. The readers'
verdicts are shown, with the line that a verdict decides nothing. Also said plainly:

- a finding whose words are not in the paper;
- a reader that did not answer, with a button to ask it again;
- that all readers were models of one company, or that a model was asked about figures it cannot see.

The engine knows all of this today, and prints it as text only. (`review`, R4)

**4. Answer each one.** Two answers count, and they are the engine's:

- "I changed the text": what was done, in a sentence. The page says whether the sentence that the finding
  is about still stands there as it was. The engine does not judge whether the change is enough.
- "I leave it as it is": why. This one carries the name of the author who decides, since the pack lists it.
  Today it says "not recorded" where nobody wrote a name, and prints a model's name as it prints a person's.

Where the reader gave the wording it wants, the change is shown in the text, struck through and underlined,
with Accept and Refuse, as the assistant's are in 0.2. Accepting is the answer. (R5, R8)

**Each round reads the text as it is.** One word changed in the paper makes every earlier reading out of
date, and at the last stage the engine then refuses the pack until a round has read the new text. That is
right, and it costs a round. So the page says it before the first answer: "Make all your changes, then ask
for the next round." The next round is not shown the last one's findings.

## Co-authors

A page of the project.

1. **A page for each.** The person ticks who gets one. The engine makes a file for each with the paper to
   read, and beside it the numbers, the quotes and the references to confirm. It opens in any browser. The
   app shows the files in their folder, and the person sends them. The app sends no mail. Moving the paper
   to "internal review" or "submission" makes these files too, and the app says so before it does it.
   (`checker build`, R9)
2. **What came back.** The person drops the file of answers, or a Word file with changes and comments.
   Before anything is written the app shows whose it is, how many answers it has, and which say that
   something is wrong. It also says how far the name can be trusted: whether the file comes from a page made
   here, or only says so. Then the person says yes. (`checker import`, `import`, R9)
3. **Where each stands.** One line for each co-author: page made, what came back, what they said is wrong,
   comments with no answer, and whether they approved this version. (`checker status`, R9, R13)
4. **Their comments.** Each one, with its place in the paper, and the same two answers as a finding of the
   panel. The engine refuses the pack while one has none. (R5)
5. **Their approval.** On their own page, under the paper, a co-author can press "I approve this version",
   and it comes back in the file with their answers. The engine holds it to the version they read. If the
   text changed since, it says so and counts it as old. (R10)

## Send it

A page of the project. It is a list from top to bottom, and each line says whether it is done. The order
matters, since a change to the text undoes the lines after it: the readings, the approvals and the pack.

**1. The journal.** The person names it, opens its instructions in their browser, saves the page and drops
it here. Then a model reads that page, and proposes each rule the engine can check: words in the abstract
and in the paper, tables, figures, references, sections and statements it asks for, the kind of file it
takes. Rules that no check can read, such as what the covering letter must say, are listed apart.

- **What is sent is the journal's page and nothing of the paper**, not even its title. The app asks first, as
  for the panel. A model on this computer will do.
- **The engine holds each proposal to the page** before the person sees it: the sentence must be there, and
  must have the number in it. One that fails is not shown as a rule.
- **The person confirms each**, with its sentence beside it, or changes it, or says that the page is silent.
  None is on before that, and there is no "confirm all". The record says who confirmed it.
- **With no model at all**, the page is shown as text. The person selects a sentence and says which limit it
  is. It is slower, and nobody is kept from making a pack.

(`journal`, `style`, `set`, R11)

**2. What is left.** What the engine says for the last stage, in three groups: what stops the pack, what
only a person can settle, and what to look at. It took about 30 to 45 seconds on the example, so the page
keeps the last answer on screen, with its time, while it asks again. Each line has a button to where it is
answered: the text, how AI was used, the panel, the co-authors, and these two:

- **The reporting checklist**, if the paper follows one. Each item in the guideline's own words. The person
  selects the sentence of the paper that answers it, or says why it does not apply. The guideline is fetched
  from its publisher after a question. (`fetch`, `transcribe`, `checklist`, R12)
- **The figures.** Each picture, with its caption, its text for blind readers and the engine's few
  questions: do the values match, can it be read, does the caption say what it shows. A person or a model
  has looked, and it is written who. A figure drawn again is asked again. (`review --record-figure`, R12)

(`check --stage submission --json --next`)

As built (2027-01-02), the figures: the line lists each with where it stands, who looked last and when, and
leads to a page of its own, with the picture beside its words. The engine's questions come once the picture
was drawn in the window, or opened in its own program where the window draws none of its kind. Nothing is
filled in for the person. What they write is kept on this computer alone until they say that they have
finished. The engine then says where it would be filed, the page asks, and a yes files it whole with the
digest of the picture that they were shown. Before the yes is given to the engine the figure is read once
more: where the picture, its caption, its text for blind readers or its record is another, nothing is filed,
the page shows how it is now, and each question is open again with the person's words kept.

The page says what the engine cannot yet be asked for: nothing in the app writes the text for blind readers,
which the page names the file of, or an author's answer to what was raised about a figure. A picture that the
text takes from outside the paper's folder is not shown, and nothing is filed for it: the page says where to
put it. The engine gives such a one by its name alone, so where two pictures have one name, neither is looked
at from the app. Anybody who looks at one again at the same picture takes the place of who looked before,
whose reading is kept beside it. Where that one had something against the figure, the page says so.

As built (2027-01-02), the reporting checklist: the line names each guideline that the paper follows, with how
many of its items are answered. One whose items are not on this computer is fetched from its publisher, or
from an open archive that has it, and made a list of, on a yes to a question that says what that site sees. The page has the items in the
guideline's words, with whose they are and what they may be used for, and the paper beside them as a reader
sees it. The person selects words in it and takes them, or types them, or says why the item does not apply.
The page shows what would be written, and where. On a yes the paper is read once more: where it is another than
the one that was shown, nothing is written and the page shows it as it is. The engine holds the item, with the
answer it had, to what was shown, and writes the answer or says why it does not.

What the page does not do:

- What is typed for an item and not written is kept as long as the app runs, and in no file. A crash loses it.
- The title is in `paper.yaml` and not in the paper's text, so its words have to be typed.
- Before a guideline is fetched, the engine does not say where it is fetched from or under which licence, so the
  question says that the licence is known after it. The page shows both where the engine gives them.
- It says that an item is answered, and not that the words do what the item asks. The page says so.

**3. The covering letter.** A text of the project, begun by the engine with what is on record: the title,
the journal, the authors, the statements the journal wants there. The person writes it in the
app as they write the paper, so a number in it is checked as one in the paper is. It goes in the pack as a
Word file. (R14)

As built (2027-01-01): the line says what still stops the pack, each in the engine's words, apart from what is
only to look at. "Begin the letter" is there only while there is none. Nothing is written before that press,
and then only what the engine puts there. A letter is opened on the page for writing, with what the journal
asks of it beside the text. The engine's live checks read no file but the paper's own, so a number typed in
the letter is found once the letter is saved, and the page says so there. Where a journal takes no letter,
none is begun: the line stays "Not begun", and the pack can be made. The line is read as the app's own, since
the engine takes one job at a time in a paper: what the person presses meanwhile goes first. After a save or
another change it says that it may be from before, until it is read again.

The engine lists the letter of the next submission alone. One that is open when the journal or the round
changes stays open and is said to be that of an earlier submission. It stops no pack unless something in it
was typed and not saved, and nothing that is said of the next letter stands beside it. `text/reworded` is what
tells such a letter from one whose file was deleted, which is then on the screen alone. It does not say whether
the file of an earlier letter is still there, so what such a letter says is always kept as its text is closed.

The engine writes the letter before it reads the paper's results, so it can end with no word of the letter
though one was begun. The page then goes by what is in the folder, and where that cannot be read it says that
it does not know. Where the letter is no longer among the files of the text, the page for writing says that it
is not open there, since it would show another file with no word of why.

**4. Approvals and sign-offs.** Below.

**5. The pack.** One button. The app shows the engine's steps, then the files: the paper, the supplement,
the title page, who did what, the declarations, the checklist, the figures, the letter, the answers to
reviewers when there are some, and the list of them all. It says what is not there and why. "Show the
folder" opens it. **The app does not send it to the journal.** The person does that, on the journal's site.
If the text changes afterwards, the page says that the pack is of an earlier version; today nothing says
so. (`submit`, R15)

**6. Data and code.** Where the journal asks for them in a repository, the app makes the file to deposit,
and shows what is in it, what is left out and why. The person puts it on the repository's site, and types
here the DOI it gives. (`package`, R16)

**7. The proof.** Later, when the publisher sends the paper set in type, the person drops it here. The app
lists where it differs from what was sent: a digit, a sign, a name, a line left out. (`proof`)

### Approvals and sign-offs

**An approval.** The app shows the paper as it was last built, with its day and a button to open it. The
person chooses their name among the authors, and presses "I have read this version, and it may be sent". If
the text changed while the page was open, nothing is written and the page says so. (`approve`, R13)

**A sign-off.** The page lists what needs one, in the engine's words, and who may give it: the
corresponding author for a journal's rule no check reads, the statistician for a doubt about a method, the
data's custodian for a provider. The person says who they are, may say why, and presses "I accept this". The
engine refuses anybody else, as was tried. (`sign`, R13)

**The limit, said on the page.** The app cannot know who is at the keyboard. An approval says who pressed
the button here, not that they read. So the page says: "Press only for yourself." An approval that came by
e-mail is still one, and the pack can be made without it.

## What never happens without the person

| What                                                 | What the person does                                                     | What holds it in the engine                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| The paper goes to a model's provider                 | reads what would go and to whom, and says yes, for each run              | `review --run` takes that yes for exactly what was shown. If the paper changed, it sends nothing. It does this today |
| A model on this computer reads somebody else's paper | says that the journal allows it, for each paper                          | R3: only a model that Ollama says it runs here, and only then                                                        |
| A journal's page goes to a model                     | says yes, each time                                                      | R11: that page and nothing else                                                                                      |
| Somebody else's paper is deleted                     | says yes, with the names of the files that would go                      | R2                                                                                                                   |
| References are looked up                             | says yes, each time                                                      | `--lookup` is off, and `--dry-run` lists what would go                                                               |
| An approval, a sign-off                              | says who they are, and presses the button, for one version and one thing | R13: the yes is for what was shown. `sign` refuses who may not                                                       |
| A finding or a comment is answered                   | writes the answer, and for "I leave it" says who decides                 | R5: the name is one of the authors'                                                                                  |
| A co-author's file is taken as their word            | sees whose it is, and says yes                                           | `checker import` keeps whether the page was made here                                                                |
| The paper is said to be ready, or changes journal    | says yes                                                                 | `set` says that it is the authors' act                                                                               |
| The paper goes to a journal, a mail is sent          | does it, outside the app                                                 | there is no such command                                                                                             |
| Data and code are published with a DOI               | does it, on the repository's site                                        | the app never starts `deposit` on its own page, and a DOI cannot be taken back                                       |

The assistant of 0.2 has none of these in its list of tools. Nor does an agent through `mcp`.

## What 0.3 needs from the engine

Sent to the engine's coordinator with this page. "Behaviour" is something the engine cannot do yet; "data"
is something it does and prints as text only. The last column is the pull request, below, that waits.

|     | Command or gate                                  | What is missing at 0.2.581                                                                                                                                                                                                                                                                                                                                                                                                                               | Kind      | Waits  |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ |
| R1  | `audit --report-draft`, `compare --report-draft` | The draft of a report as a Word file. Today it is Markdown only.                                                                                                                                                                                                                                                                                                                                                                                         | behaviour | 3      |
| R2  | `audit`, `compare`, `review`, `mcp`, the hooks   | A folder marked as somebody else's paper: made by a command, read by all that send or give a text to a model, and deleted by a command, which first lists what would go. In it `audit` and `compare` find the versions and the comments by themselves. Today nothing marks one, and the guide for referees relies on the reader.                                                                                                                         | behaviour | 4      |
| R3  | new, beside `audit`                              | One reading of a marked paper by a model that Ollama runs here, with its points and a first report as data and as a Word file. Refused for any other model, and where Ollama does not say. The panel cannot do it: it needs a project, and ends with "no paper.yaml found".                                                                                                                                                                              | behaviour | 5      |
| R4  | `review`, G11                                    | `review --json`: each round, its panel, its readings with their verdicts, each finding with its words, its place in the text today, its answer and who gave it, the sentences that several are about, and what is said of the round. Alone, `--json` is refused with exit 2.                                                                                                                                                                             | data      | 6      |
| R5  | `review`, G11                                    | A command that answers one finding of a reading, or one comment of a co-author, and leaves the rest of the file as it is: what was done, or why not and which author decides. It refuses if the file changed since it was shown, and a name that is no author's. Today only `import` of a Word file writes an answer; all else is typed in YAML.                                                                                                         | behaviour | 7, 10  |
| R6  | `review`, G11                                    | The panel of a round as data, before it has run: its reviewers, what each looks at and why, and who reads. A command that writes it, from the engine's own four or from the round before.                                                                                                                                                                                                                                                                | behaviour | 8      |
| R7  | `review --record`, `--seal`                      | A person's reading filed whole, with its findings and the words each is about, and sealed. Today the file is made empty, and the findings are typed in YAML.                                                                                                                                                                                                                                                                                             | behaviour | 8      |
| R8  | `review --suggestions`                           | The wordings a round asks for, as data: the old words, the new, where they stand, or why one cannot be placed. Taking or refusing one, through the proposals of E11, which also answers the finding.                                                                                                                                                                                                                                                     | behaviour | 9      |
| R9  | `checker build`, `import`, `status`              | `--json` for the three, and for `import` a look that writes nothing: whose file, from which page, how many answers, which say that something is wrong.                                                                                                                                                                                                                                                                                                   | data      | 10     |
| R10 | `checker`, approvals                             | "I approve this version" on the co-author's page. It comes back with the answers and becomes an approval of the version they read, which says that it came by that file.                                                                                                                                                                                                                                                                                 | behaviour | 10     |
| R11 | `journal`, `style`, `set`, G4                    | The journal's rules as data, and what is known of each. A run that has a model read the saved page and propose each rule with its sentence, asked for and paid as the panel is (`agreed`, `keys`), each held to the page before it is given. A command that writes one rule with its sentence and who confirmed it, or that the page is silent. The engine's audit page already makes such rules from a form, without the sentences (`journal_form.py`). | behaviour | 11     |
| R12 | `checklist`, `review --record-figure`, G5, G10   | The checklist's items as data, with the guideline's words and what answers each, and a command that writes one. The figures and where each stands, and a figure's reading filed whole; the second reading of one is refused today.                                                                                                                                                                                                                       | both      | 12     |
| R13 | `approve`, `sign`                                | As data: who has approved, whose approval is of an earlier version, what can be signed and by whom. Today only `submit` says the first, once it has made the pack, and `sign` says the last when given a wrong name. Both take the yes for what was shown (`agreed`), as `declare` does.                                                                                                                                                                 | both      | 10, 13 |
| R14 | `submit`, G2, G4                                 | A covering letter as a text of the project: begun from what is on record, listed with the texts, checked as the paper is but not counted in it, and put in the pack as a Word file. Today `submit` says "No file in the project holds it".                                                                                                                                                                                                               | behaviour | 14     |
| R15 | `submit`                                         | `submit --json`: the files, what is not there and why, what a person still does, and its steps while it runs. A finding when the pack on disk is of an earlier text.                                                                                                                                                                                                                                                                                     | both      | 15     |
| R16 | `package`, `set`                                 | `package --dry-run --json`. The licence, what may be shared, how to ask for the rest, and the DOI, each written by `set`. Today they are typed in `paper.yaml`.                                                                                                                                                                                                                                                                                          | both      | 16     |
| R17 | `proof`                                          | Its data has no schema. The app can do without.                                                                                                                                                                                                                                                                                                                                                                                                          | data      | none   |

R2 and R4 are the two to begin with: R2 for what testers get first, and R4 because it only says as data
what is printed today and the whole panel waits for it. Then R3 and R5, then R9 and R13.

## How it is tested

Tests are written first, and each promise has a case that shows it can fail. The stand-in provider is the
one the panel's tests use: a small server on the same computer. No test calls a real one.

| The promise                                     | How it is tested                                                                                                                                                                                                           | The case that shows the test can fail                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Somebody else's paper goes nowhere**          | A paper with invented words is audited, compared, read by a stand-in Ollama and reported on, with a stand-in provider and a stand-in registry set up. Neither of these two hears anything                                  | The references are looked up, after the yes: the registry hears of them         |
| Only a model that runs here reads it            | The stand-in Ollama says that it passes the model on, then says nothing of it, then is off. No reading is asked for                                                                                                        | It says that it runs the model: the paper arrives, once                         |
| The mark holds                                  | In a marked folder, with a provider's key set, each command that sends is started, and each tool of the assistant and of `mcp` is called: refused                                                                          | With the mark taken off the example, the same commands run                      |
| A model's words are known as such               | The draft holds the model's mark on each paragraph it wrote, its two empty places, and the line for the journal                                                                                                            | A stand-in that writes a verdict: it is in no draft                             |
| Somebody else's paper is gone once deleted      | The disk's folders that the app and the engine write to are searched for the invented words                                                                                                                                | The search is made before: it finds them in the marked folder, and nowhere else |
| **A panel round is made from the app alone**    | On a copy of the example: a panel is composed, sent to the stand-in provider, read, each finding answered, and a second round asked. The engine then has nothing against the review                                        | One finding is left with no answer: the engine refuses                          |
| A reader's words are not changed by an answer   | After each kind of answer the seal still holds                                                                                                                                                                             | A finding made less serious by hand: the engine says the reading was changed    |
| An answer is not written over another's         | The record is changed outside between showing and answering: refused, and both are there                                                                                                                                   | The same with no change outside: it is written                                  |
| A model does not decide                         | "I leave it" with a model's name is refused                                                                                                                                                                                | An author's name is taken                                                       |
| **An approval is of what was shown**            | The text is changed between the page and the button: nothing is written                                                                                                                                                    | Not changed: it is written, and lapses with the next change of the text         |
| Only who may can sign                           | Another author is chosen, by a call the page does not offer: refused                                                                                                                                                       | The right one signs                                                             |
| No approval and no sign-off without a press     | The stand-in model of the assistant asks for each of the acts in the table above, by name. The folder is the same after                                                                                                    | The person's own press writes it                                                |
| A co-author's file is not taken for another's   | A file made on another computer, and one edited by hand, are shown as only claiming a name                                                                                                                                 | One made here is shown as such                                                  |
| **A pack is made from the app alone**           | From a copy of the example with no journal: the rules are taken from a saved page, by the stand-in provider and again with no model, each line of the list is settled, the pack is made. Its list of files is the folder's | One rule is broken after that: no pack, and the page says which                 |
| A model's misreading is not a rule              | The stand-in provider proposes a sentence that is not on the page, a number its sentence does not have, and a right one. The first two are not offered                                                                     | The right one is offered, and is on only once it is confirmed                   |
| Nothing of the paper goes with a journal's page | The paper has invented words, its title too. The stand-in provider hears none of them                                                                                                                                      | It hears the words of the journal's page                                        |
| An old pack is not taken for the new            | One word is changed after the pack: the page says that it is of an earlier version                                                                                                                                         | The engine of today says nothing                                                |
| A number in the covering letter is checked      | A number that the paper does not have is typed in it                                                                                                                                                                       | One put in from the list passes                                                 |

By hand, before the release: one real round with each provider that has a key, on a paper that may be
shown; a co-author's page on a phone and in three browsers; the whole of "Send it" with a journal's real
page; two models that Ollama runs, on a paper that may be used for this, held to what a person finds in it;
NVDA and Narrator; and one paper followed from the first round to the pack.

## The order of the pull requests

Each can be used or tested by itself, and no two that touch the same files are open at once. "Now" means
that it can be built while 0.2 is being finished: it touches neither `src/write`, nor `src/respond`, nor
`src/project/ProjectScreen.tsx`.

|     | What                                                                                                 | Files                           | Waits for                            | Now |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------ | --- |
| 1   | This page                                                                                            | `docs`                          |                                      | yes |
| 2   | Somebody else's paper: whose it is, the kind of study, the citations. No model, and nothing kept yet | `src/audit`                     | nothing                              | yes |
| 3   | Somebody else's paper: the revision, the report                                                      | `src/audit`                     | 2; R1 for the Word file only         | yes |
| 4   | Somebody else's paper: its folder, and deleting it                                                   | `src/audit`, the shell          | 3, R2                                | yes |
| 5   | Somebody else's paper: a model on this computer, and its draft                                       | `src/audit`                     | 4, R3                                | yes |
| 6   | The panel: what they wrote                                                                           | `src/panel`, new files          | R4                                   | yes |
| 7   | The panel: the answers                                                                               | `src/panel`                     | 6, R5                                | yes |
| 8   | The panel: who reads, and a person's reading                                                         | `src/panel`                     | 7, R6, R7, and app PR 45             | yes |
| 9   | The panel: a wording taken or refused in the text                                                    | `src/panel`, `src/write`        | 8, R8, and app PR 50                 |     |
| 10  | Co-authors: the pages, what came back, the comments, who approved                                    | new folder, `ProjectScreen.tsx` | R5, R9, R10, R13, and the end of 0.2 |     |
| 11  | Send it: the journal and its rules                                                                   | new folder, `ProjectScreen.tsx` | 10, R11                              |     |
| 12  | Send it: what is left, the reporting checklist, the figures                                          | the same folder                 | 11, R12                              |     |
| 13  | Send it: approvals and sign-offs                                                                     | the same folder                 | 12, R13                              |     |
| 14  | Send it: the covering letter                                                                         | the same folder, `src/write`    | 13, R14                              |     |
| 15  | Send it: the pack                                                                                    | the same folder                 | 14, R15                              |     |
| 16  | Send it: data and code, and the proof                                                                | the same folder                 | 15, R16                              |     |
| 17  | What the by-hand list and the testers showed                                                         |                                 |                                      |     |

**2 can start first**, today, on the engine the app has, and 3 after it. Beside them 6 can be built once R4 is
in a released engine: the two share no file but the list of English texts and the style sheet, where each
adds lines of its own. The new pages have their own folders, so 10 and 11 need `ProjectScreen.tsx` only for
the button that opens them.

**On 1 January 2027 the order of 11 to 16 changed**: the engine has R13, R15 and R16, and neither R11 nor
R12 yet. So 15 comes first, with the page itself, then 13. The page shows a line once it is built, and none
that is only planned.

Testers get a package after 3, after 5, after 8 and after 15. The privacy page changes in the pull request
that makes it true: 4 for the folder of somebody else's paper, 5 for the model that reads it, 11 for the
journal's page.

## Settled by this page

Small choices, each made for the reason given. Any can be changed.

- **The report on somebody else's paper is finished in Word**, not in the app. It ends in a journal's form,
  where it is pasted.
- **Nothing reads somebody else's paper before it is in its folder.** The page asks for the paper, a place and
  a name, and has one button, which copies it. A reading of the file as it lies in "Downloads" would leave
  its report among the computer's temporary files, with no mark.
- **The files of an audit are made in that folder**, not among the temporary ones, so they carry its mark and
  go with it. The question before a deletion does not name them: they are the app's, and it removes them
  first.
- **The window keeps nothing that is typed in a form.** WebView2 does by default, as a browser does, and
  the search for the paper's words found the name of its folder there once all else had gone. The app turns
  that off, and removes what an earlier version kept.
- **The app proposes a name that says nothing of the paper**, "Review" and the day, since a name is in every
  path and in the app's list.
- **With two versions the page begins with the comparison.** The newest one alone is the other choice.
- **A marked folder that is opened or dropped as a project opens on "Audit a paper".**
- **The yes to a deletion is for the list that was shown.** Where a file came or changed since, nothing goes,
  and the person is asked again with the new list.
- **The model on this computer writes no verdict**, and nothing to the editor alone. Those are the person's,
  and a draft that had them would be sent as it is one day.
- **Its question asks whether the journal allows it**, and the app does not check that. It cannot.
- **A journal's rules can be entered with no model.** The checks of this project need none, and somebody
  with no key must still be able to make a pack.
- **A suggested wording is taken in the app**, not in Word, since a round has to be made entirely from the
  app. The Word file stays under "All tools".
- **A person can be a reader.** Somebody with no key and no wish for one can then finish a round.
- **"Skip the checks" is not offered** on the page for the pack. It stays under "All tools".
- **The co-author's page opens from its folder**, as every web page the engine writes does since 0.2.
- **A verdict has no colour of its own**, since it decides nothing. A finding says its weight in words.

## Not in 0.3

- **0.4, the data analysis.** A finding that asks for a new result is answered there. 0.3 shows it, and
  opens the script's folder.
- **0.5, the literature.** What the last stage says about sources, passages, topics and searches is listed
  with the engine's hint. The pages that answer it are 0.5's.
- Sending to a journal's site, or by mail; publishing a deposit; a post about the paper.
- An editor's workspace: a journal's rules for somebody else's paper, and the letter back to its authors.
- A provider's model that reads somebody else's paper, and a conversation about one with any model. An AI
  that writes the covering letter.
- Choosing among several journals, and their fees and speed. The engine keeps such a list, and "All tools"
  has it.
- Two people working in one folder at the same time.
- macOS, Linux, and any language but English.
