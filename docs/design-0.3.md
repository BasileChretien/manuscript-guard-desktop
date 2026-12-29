# Release 0.3: review and submit

The third release of the desktop app. A researcher has the paper read before it goes out, by AI models or
by people, and answers what they found. Co-authors read it, check it and approve it. The app says what is
left to do for a journal and makes the files to send. And somebody who was asked to review another
person's paper can check it without showing it to anyone. It is done when a panel round and a submission
pack are made entirely from the app.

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

## Questions for Basile

Each will be put to him in a question box, with the recommended choice first. The sections below are
written as if he took it.

## Where it is in the app

The menu does not change. Four places do:

| Place                   | Today                                  | In 0.3                                                                              |
| ----------------------- | -------------------------------------- | ----------------------------------------------------------------------------------- |
| **Audit a paper**, menu | any paper, checked once                | asks first whose paper it is; for somebody else's, also a revision and a report     |
| **Review panel**, menu  | sends the paper, and stops there       | who reads, what they wrote, the answers, the next round                             |
| **Co-authors**, project | nothing; the tools are under All tools | a page for each to read, what came back, their comments                             |
| **Send it**, project    | nothing; the tools are under All tools | the journal, what is left, the letter, the approvals, the pack, and later the proof |

## Somebody else's paper

A journal sends a paper in confidence. The page "Audit a paper" begins with one question, **"Whose paper is
it?"**: "Mine", or "Somebody else's, sent to me to review". The answer is not kept. "Mine" gives the page
of today. The other gives this:

| Step                 | What the person does and sees                                                                                                                                                                                                      | The engine                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1. The paper         | Chooses it or drops it: Word, PDF, LaTeX or Markdown. One line says that it stays on this computer.                                                                                                                                | `audit`                                      |
| 2. The kind of study | Says whether it is a trial, watches people without a trial, or neither. In the second kind the engine looks for words that claim a cause.                                                                                          | `audit --design`                             |
| 3. What was found    | Reads each finding with its page and line. What is wrong for sure comes first, such as a P value that does not fit its interval. What could not be checked is said too, such as the tables of a PDF.                               | `audit --json`                               |
| 4. The references    | May have them looked up. This is off, and asked each time. The question says that what is sent can point to the paper, a trial's number most of all.                                                                               | `audit --lookup`, `--dry-run` first          |
| 5. The citations     | May have a file made that sets each citation beside its sentence, with room for a judgement.                                                                                                                                       | `audit --cited`                              |
| 6. The report        | Presses "Start my report". It holds what was found and where, and no opinion. It opens in Word, and the person writes the rest there.                                                                                              | `audit --report-draft`, R1                   |
| 7. When it is back   | Gives the version before, the new one, and if they have them the authors' letter and their own first comments. Sees what changed, which findings are new, and where each comment stands. Whether it was answered is theirs to say. | `compare` with `--response` and `--comments` |

The commands for all but the Word file of step 6 are there, and give their answers as data.

**What the app refuses for such a paper:**

- There is no button on this page that leads to a model. No model reads it, on this computer or anywhere.
  The committee of the medical journals' editors tells reviewers to
  [ask the journal before they use AI](https://www.icmje.org/recommendations/browse/roles-and-responsibilities/responsibilities-in-the-submission-and-peer-peview-process.html).
- The engine refuses too. The panel, the approvals and the pack need a project, and a paper by itself is
  none: each ends with "no paper.yaml found". The assistant is a page of a project.
- Nothing of it is kept: not its name, not its folder, no words of it in a log. The files made to be saved
  are in the app's own folder until the next audit or until the app is closed, as today, and then go. The
  second round is begun by choosing the files again.

**One hole the app cannot close.** Somebody can make a project around a paper that is not theirs, and send
it to the panel. So the panel's question says: "Never send a paper that a journal gave you to review."

An editor's own report, a journal's rules and the letter back to the authors stay under "More options".

## The review panel

The page has four parts, in the order of the work. Sending is there today and does not change.

**1. Who reads.** The reviewers of this round, each with what they look at, in words the person can change.
The first round starts from the engine's own four, which assume no field; a later one starts from the round
before. A reviewer can be added or taken out. Beside each: which models read it, or which person. For
somebody with no key, all can be people. (`review/panel-N.yaml`, R4)

**2. Send it to be read.** As today: what would go, to whom, how many calls, the terms, the question.
(`review --run`)

**A person reads.** They say who they are and which reviewer they stand for. They read the paper, and for
each thing they find they select the words it is about, say how serious it is, and write it. "I have
finished" files it all at once and seals it, so nobody can soften it later. (`review --record`, `--seal`, R5)

**3. What they wrote.** One list for the round, the serious ones first. Each shows the words of the paper it
is about, who wrote it and as which reviewer, and whether it has an answer. Where two readers or more are
about the same sentence, that is said: it groups places, and says nothing of who is right. The readers'
verdicts are shown, with the line that a verdict decides nothing. Also said plainly:

- a finding whose words are not in the paper;
- a reader that did not answer, with a button to ask it again;
- that all readers were models of one company, or that a model was asked about figures it cannot see.

The engine knows all of this today, and prints it as text only. (`review`, R2)

**4. Answer each one.** Two answers count, and they are the engine's:

- "I changed the text": what was done, in a sentence. The page says whether the sentence that the finding
  is about still stands there as it was. The engine does not judge whether the change is enough.
- "I leave it as it is": why. This one carries the name of the author who decides, since the pack lists it.
  Today it says "not recorded" where nobody wrote a name, and prints a model's name as it prints a person's.

Where the reader gave the wording it wants, the change is shown in the text, struck through and underlined,
with Accept and Refuse, as the assistant's are in 0.2. Accepting is the answer. (R3, R6)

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
   (`checker build`, R7)
2. **What came back.** The person drops the file of answers, or a Word file with changes and comments.
   Before anything is written the app shows whose it is, how many answers it has, and which say that
   something is wrong. It also says how far the name can be trusted: whether the file comes from a page made
   here, or only says so. Then the person says yes. (`checker import`, `import`, R7)
3. **Where each stands.** One line for each co-author: page made, what came back, what they said is wrong,
   comments with no answer, and whether they approved this version. (`checker status`, R7, R11)
4. **Their comments.** Each one, with its place in the paper, and the same two answers as a finding of the
   panel. The engine refuses the pack while one has none. (R3)
5. **Their approval.** On their own page, under the paper, a co-author can press "I approve this version",
   and it comes back in the file with their answers. The engine holds it to the version they read. If the
   text changed since, it says so and counts it as old. (R8)

## Send it

A page of the project. It is a list from top to bottom, and each line says whether it is done. The order
matters, since a change to the text undoes the lines after it: the readings, the approvals and the pack.

**1. The journal.** The person names it, opens its instructions in their browser, saves the page and drops
it here. The app shows its text. For each rule the engine can check (words in the abstract and in the
paper, tables, figures, references, sections and statements it asks for, the kind of file it takes) the
engine shows the sentences that seem to say it. The person presses the right one, or says that the page is
silent. So each limit keeps the sentence it came from, which the engine demands, and no model is needed.
Rules that no check can read, such as what the covering letter must say, are kept as a list. (`journal`,
`style`, `set`, R9)

**2. What is left.** What the engine says for the last stage, in three groups: what stops the pack, what
only a person can settle, and what to look at. It took about 30 to 45 seconds on the example, so the page
keeps the last answer on screen, with its time, while it asks again. Each line has a button to where it is
answered: the text, how AI was used, the panel, the co-authors, and these two:

- **The reporting checklist**, if the paper follows one. Each item in the guideline's own words. The person
  selects the sentence of the paper that answers it, or says why it does not apply. The guideline is fetched
  from its publisher after a question. (`fetch`, `transcribe`, `checklist`, R10)
- **The figures.** Each picture, with its caption, its text for blind readers and the engine's few
  questions: do the values match, can it be read, does the caption say what it shows. A person or a model
  has looked, and it is written who. A figure drawn again is asked again. (`review --record-figure`, R10)

(`check --stage submission --json --next`)

**3. The covering letter.** A text of the project, begun by the engine with what is on record: the title,
the journal, the authors who approved, the statements the journal wants there. The person writes it in the
app as they write the paper, so a number in it is checked as one in the paper is. It goes in the pack as a
Word file. (R12)

**4. Approvals and sign-offs.** Below.

**5. The pack.** One button. The app shows the engine's steps, then the files: the paper, the supplement,
the title page, who did what, the declarations, the checklist, the figures, the letter, the answers to
reviewers when there are some, and the list of them all. It says what is not there and why. "Show the
folder" opens it. **The app does not send it to the journal.** The person does that, on the journal's site.
If the text changes afterwards, the page says that the pack is of an earlier version; today nothing says
so. (`submit`, R13)

**6. Data and code.** Where the journal asks for them in a repository, the app makes the file to deposit,
and shows what is in it, what is left out and why. The person puts it on the repository's site, and types
here the DOI it gives. (`package`, R14)

**7. The proof.** Later, when the publisher sends the paper set in type, the person drops it here. The app
lists where it differs from what was sent: a digit, a sign, a name, a line left out. (`proof`)

### Approvals and sign-offs

**An approval.** The app shows the paper as it was last built, with its day and a button to open it. The
person chooses their name among the authors, and presses "I have read this version, and it may be sent". If
the text changed while the page was open, nothing is written and the page says so. (`approve`, R11)

**A sign-off.** The page lists what needs one, in the engine's words, and who may give it: the
corresponding author for a journal's rule no check reads, the statistician for a doubt about a method, the
data's custodian for a provider. The person says who they are, may say why, and presses "I accept this". The
engine refuses anybody else, as was tried. (`sign`, R11)

**The limit, said on the page.** The app cannot know who is at the keyboard. An approval says who pressed
the button here, not that they read. So the page says: "Press only for yourself." An approval that came by
e-mail is still one, and the pack can be made without it.

## What never happens without the person

| What                                              | What the person does                                                     | What holds it in the engine                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| The paper goes to a model's provider              | reads what would go and to whom, and says yes, for each run              | `review --run` takes that yes for exactly what was shown. If the paper changed, it sends nothing. It does this today |
| References are looked up                          | says yes, each time                                                      | `--lookup` is off, and `--dry-run` lists what would go                                                               |
| An approval, a sign-off                           | says who they are, and presses the button, for one version and one thing | R11: the yes is for what was shown. `sign` refuses who may not                                                       |
| A finding or a comment is answered                | writes the answer, and for "I leave it" says who decides                 | R3: the name is one of the authors'                                                                                  |
| A co-author's file is taken as their word         | sees whose it is, and says yes                                           | `checker import` keeps whether the page was made here                                                                |
| The paper is said to be ready, or changes journal | says yes                                                                 | `set` says that it is the authors' act                                                                               |
| The paper goes to a journal, a mail is sent       | does it, outside the app                                                 | there is no such command                                                                                             |
| Data and code are published with a DOI            | does it, on the repository's site                                        | the app never starts `deposit` on its own page, and a DOI cannot be taken back                                       |

The assistant of 0.2 has none of these in its list of tools. Nor does an agent through `mcp`.

## What 0.3 needs from the engine

Sent to the engine's coordinator with this page. "Behaviour" is something the engine cannot do yet; "data"
is something it does and prints as text only. The last column is the pull request, below, that waits.

|     | Command or gate                                  | What is missing at 0.2.581                                                                                                                                                                                                                                                                                                                       | Kind      | Waits |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- | ----- |
| R1  | `audit --report-draft`, `compare --report-draft` | The draft of a report as a Word file. Today it is Markdown only.                                                                                                                                                                                                                                                                                 | behaviour | 3     |
| R2  | `review`, G11                                    | `review --json`: each round, its panel, its readings with their verdicts, each finding with its words, its place in the text today, its answer and who gave it, the sentences that several are about, and what is said of the round. Alone, `--json` is refused with exit 2.                                                                     | data      | 4     |
| R3  | `review`, G11                                    | A command that answers one finding of a reading, or one comment of a co-author, and leaves the rest of the file as it is: what was done, or why not and which author decides. It refuses if the file changed since it was shown, and a name that is no author's. Today only `import` of a Word file writes an answer; all else is typed in YAML. | behaviour | 5, 8  |
| R4  | `review`, G11                                    | The panel of a round as data, before it has run: its reviewers, what each looks at and why, and who reads. A command that writes it, from the engine's own four or from the round before.                                                                                                                                                        | behaviour | 6     |
| R5  | `review --record`, `--seal`                      | A person's reading filed whole, with its findings and the words each is about, and sealed. Today the file is made empty, and the findings are typed in YAML.                                                                                                                                                                                     | behaviour | 6     |
| R6  | `review --suggestions`                           | The wordings a round asks for, as data: the old words, the new, where they stand, or why one cannot be placed. Taking or refusing one, through the proposals of E11, which also answers the finding.                                                                                                                                             | behaviour | 7     |
| R7  | `checker build`, `import`, `status`              | `--json` for the three, and for `import` a look that writes nothing: whose file, from which page, how many answers, which say that something is wrong.                                                                                                                                                                                           | data      | 8     |
| R8  | `checker`, approvals                             | "I approve this version" on the co-author's page. It comes back with the answers and becomes an approval of the version they read, which says that it came by that file.                                                                                                                                                                         | behaviour | 8     |
| R9  | `journal`, `style`, `set`, G4                    | The journal's rules as data, and what is known of each. From the saved page, the sentences that seem to state each one. A command that writes one rule with its sentence, or that the page is silent. The engine's audit page already makes such rules from a form, without the sentences (`journal_form.py`).                                   | behaviour | 9     |
| R10 | `checklist`, `review --record-figure`, G5, G10   | The checklist's items as data, with the guideline's words and what answers each, and a command that writes one. The figures and where each stands, and a figure's reading filed whole; the second reading of one is refused today.                                                                                                               | both      | 10    |
| R11 | `approve`, `sign`                                | As data: who has approved, whose approval is of an earlier version, what can be signed and by whom. Today only `submit` says the first, once it has made the pack, and `sign` says the last when given a wrong name. Both take the yes for what was shown (`agreed`), as `declare` does.                                                         | both      | 8, 11 |
| R12 | `submit`, G2, G4                                 | A covering letter as a text of the project: begun from what is on record, listed with the texts, checked as the paper is but not counted in it, and put in the pack as a Word file. Today `submit` says "No file in the project holds it".                                                                                                       | behaviour | 12    |
| R13 | `submit`                                         | `submit --json`: the files, what is not there and why, what a person still does, and its steps while it runs. A finding when the pack on disk is of an earlier text.                                                                                                                                                                             | both      | 13    |
| R14 | `package`, `set`                                 | `package --dry-run --json`. The licence, what may be shared, how to ask for the rest, and the DOI, each written by `set`. Today they are typed in `paper.yaml`.                                                                                                                                                                                  | both      | 14    |
| R15 | `proof`                                          | Its data has no schema. The app can do without.                                                                                                                                                                                                                                                                                                  | data      | none  |

R2 and R7 are the two to begin with: they only say as data what is printed today, and two pages wait for
each. R3 and R11 come next.

## How it is tested

Tests are written first, and each promise has a case that shows it can fail. The stand-in provider is the
one the panel's tests use: a small server on the same computer. No test calls a real one.

| The promise                                   | How it is tested                                                                                                                                                                    | The case that shows the test can fail                                                |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Somebody else's paper goes nowhere**        | A paper with invented words is audited, compared and reported on, with a stand-in provider set up and a stand-in registry. Neither hears anything                                   | The references are looked up, after the yes: the registry hears of them              |
| Nothing of it is kept                         | The app's folders, its settings and its log are searched for the invented words once it has been closed                                                                             | The search is made while it is open: it finds the report to be saved                 |
| No button of that page leads to a model       | Every button of the page is walked through                                                                                                                                          | The same walk on the page for one's own paper reaches the assistant's or the panel's |
| **A panel round is made from the app alone**  | On a copy of the example: a panel is composed, sent to the stand-in provider, read, each finding answered, and a second round asked. The engine then has nothing against the review | One finding is left with no answer: the engine refuses                               |
| A reader's words are not changed by an answer | After each kind of answer the seal still holds                                                                                                                                      | A finding made less serious by hand: the engine says the reading was changed         |
| An answer is not written over another's       | The record is changed outside between showing and answering: refused, and both are there                                                                                            | The same with no change outside: it is written                                       |
| A model does not decide                       | "I leave it" with a model's name is refused                                                                                                                                         | An author's name is taken                                                            |
| **An approval is of what was shown**          | The text is changed between the page and the button: nothing is written                                                                                                             | Not changed: it is written, and lapses with the next change of the text              |
| Only who may can sign                         | Another author is chosen, by a call the page does not offer: refused                                                                                                                | The right one signs                                                                  |
| No approval and no sign-off without a press   | The stand-in model of the assistant asks for each of the acts in the table above, by name. The folder is the same after                                                             | The person's own press writes it                                                     |
| A co-author's file is not taken for another's | A file made on another computer, and one edited by hand, are shown as only claiming a name                                                                                          | One made here is shown as such                                                       |
| **A pack is made from the app alone**         | From a copy of the example with no journal: the rules are taken from a saved page, each line of the list is settled, the pack is made. Its list of files is the folder's            | One rule is broken after that: no pack, and the page says which                      |
| A limit keeps its sentence                    | Each number set from the page is held to the sentence pressed                                                                                                                       | A number is changed by hand: the engine says the sentence does not state it          |
| An old pack is not taken for the new          | One word is changed after the pack: the page says that it is of an earlier version                                                                                                  | The engine of today says nothing                                                     |
| A number in the covering letter is checked    | A number that the paper does not have is typed in it                                                                                                                                | One put in from the list passes                                                      |

By hand, before the release: one real round with each provider that has a key, on a paper that may be
shown; a co-author's page on a phone and in three browsers; the whole of "Send it" with a journal's real
page; NVDA and Narrator; and one paper that a person may use for this, followed from the first round to the
pack.

## The order of the pull requests

Each can be used or tested by itself, and no two that touch the same files are open at once. "Now" means
that it can be built while 0.2 is being finished: it touches neither `src/write`, nor `src/respond`, nor
`src/project/ProjectScreen.tsx`.

|     | What                                                                                  | Files                           | Waits for                           | Now |
| --- | ------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------- | --- |
| 1   | This page                                                                             | `docs`                          |                                     | yes |
| 2   | Somebody else's paper: whose it is, the kind of study, what is refused, the citations | `src/audit`                     | nothing                             | yes |
| 3   | Somebody else's paper: the revision, the report                                       | `src/audit`                     | 2; R1 for the Word file only        | yes |
| 4   | The panel: what they wrote                                                            | `src/panel`, new files          | R2                                  | yes |
| 5   | The panel: the answers                                                                | `src/panel`                     | 4, R3                               | yes |
| 6   | The panel: who reads, and a person's reading                                          | `src/panel`                     | 5, R4, R5, and app PR 45            | yes |
| 7   | The panel: a wording taken or refused in the text                                     | `src/panel`, `src/write`        | 6, R6, and app PR 50                |     |
| 8   | Co-authors: the pages, what came back, the comments, who approved                     | new folder, `ProjectScreen.tsx` | R3, R7, R8, R11, and the end of 0.2 |     |
| 9   | Send it: the journal and its rules                                                    | new folder, `ProjectScreen.tsx` | 8, R9                               |     |
| 10  | Send it: what is left, the reporting checklist, the figures                           | the same folder                 | 9, R10                              |     |
| 11  | Send it: approvals and sign-offs                                                      | the same folder                 | 10, R11                             |     |
| 12  | Send it: the covering letter                                                          | the same folder, `src/write`    | 11, R12                             |     |
| 13  | Send it: the pack                                                                     | the same folder                 | 12, R13                             |     |
| 14  | Send it: data and code, and the proof                                                 | the same folder                 | 13, R14                             |     |
| 15  | What the by-hand list and the testers showed                                          |                                 |                                     |     |

**2 can start first**, today, on the engine the app has. It can run beside 4, once R2 is in a released
engine, since the two share no file but the list of English texts and the style sheet, where each adds
lines of its own. Pages that are new have their own folder, so 8 and 9 need `ProjectScreen.tsx` only for the
button that opens them.

Testers get a package after 3, after 6 and after 13. The privacy page changes with 2, which adds what is
said of a paper that is not one's own, and with 6 if a person's reading keeps anything new.

## Settled by this page

Small choices, each made for the reason given. Any can be changed.

- **The report on somebody else's paper is written in Word**, not in the app. It ends in a journal's form,
  where it is pasted.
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
- A model that reads somebody else's paper. An AI that writes the report or the covering letter.
- Choosing among several journals, and their fees and speed. The engine keeps such a list, and "All tools"
  has it.
- Two people working in one folder at the same time.
- macOS, Linux, and any language but English.
