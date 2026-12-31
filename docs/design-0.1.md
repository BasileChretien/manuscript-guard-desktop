# Release 0.1: audit and check

The first release of the desktop app, for Windows. A researcher who does not use a terminal can
audit a paper written in Word, PDF or LaTeX, check a manuscript-guard project, read what the checks
found, and build the paper. It is done when ten people who do not program have checked or audited a
paper without help.

The engine's side was designed in its own repository
([the app follows the engine](https://github.com/BasileChretien/manuscript-guard/blob/main/docs/design/the-desktop-app-follows-the-engine-which-says-what-it-can-do.md),
[`serve`](https://github.com/BasileChretien/manuscript-guard/blob/main/docs/serve.md)). This page is
the app's side: its screens, its map, how the engine is bundled, where settings and keys are kept,
how the app is tested, and the order of the work.

## Decided before this page

By Basile, between 2026-12-17 and 2026-12-23, and not asked again:

- "The desktop app must be based on the engine. Engine developments must be followed by the
  desktop app." The app has no rule of its own.
- Tauri 2 with a TypeScript web interface. The shell starts the Python engine as a process,
  `python -m manuscript_guard serve`, and speaks JSON-RPC 2.0 to it over its standard input and
  output. There is no network port.
- The app pins one released engine, and a `parity` test fails when the app's map lacks a command,
  gate, feature or code.
- The app asks before it installs anything.
- Inside the app, Claude is used with an API key only.
- A Microsoft Store MSIX for the alpha, unsigned builds for testers only, SignPath later. Windows
  first.
- Findings are shown in English in 0.1.

By Basile, on 2026-12-31: "The tester file has to be available for anyone who wish to do the tests." So the
testers' package is no longer for people who were asked: it has [a public page](installer.md#giving-it-to-testers).

## Basile's answers of 2026-12-23

Each was put to him in a question box with the recommended option first. The words in quotation
marks are the option he chose.

1. **The screens are built with "React + React Aria".** React Aria Components are Adobe's
   (Apache-2.0). They have no look of their own, and carry their own words in 34 locales, French,
   Japanese and Simplified Chinese among them (counted in react-aria 3.54.0), which 0.6 needs.
   Rejected: shadcn/ui (its words are ours to translate, each copied component ours to maintain, and
   it brings Tailwind), Fluent UI (foreign on macOS and Linux at 1.0), Svelte (fewer accessible
   components, fewer contributors).
2. **The look is "A. The project's own".** The colours and type of the engine's audit page: warm
   paper, navy, teal, serif titles, with a dark version. Rejected: Windows' own look, and a plain
   black and white one.
3. **The installer carries "Everything".** Python, the engine, pandoc and poppler, so that audit,
   check and the build of a Word file work with no network and nothing more to install. A paper
   written in LaTeX still needs a LaTeX installation for its PDF, which the app says. Rejected:
   Python and the engine only, with pandoc and poppler offered through winget at first need.
4. **The app sends home "Nothing at all".** No usage counts, no crash reports, no check for a new
   version. Rejected: a version check, or usage counts, that a person could turn on. Windows' own web
   view, which draws the window, sends Microsoft some diagnostic data that no app can turn off. By default
   it sends a report when it crashes too, which the app turns off since 2026-12-31 ([privacy](privacy.md)).
5. **The engine's other commands are on an "'All tools' page"**, always in the menu, in the engine's
   own order of the work. Rejected: behind an "Advanced" switch, or left out until each has a
   screen.
6. **Rust may be installed on his computer**: "Yes, install it". It is there for development. The
   app's users never need it.

## The screens

A menu on the left holds Start, Audit a paper, the open project, All tools and Settings.

**Start.** Three ways in: audit a paper, open a project, or go on with a recent one. The last ten
projects are listed there and where a project is opened, the latest first, each with its name, its
folder and a button that takes it off the list. A folder comes on the list once the engine has said
that it is a project, and one that is taken off stays off until it is opened again. A line at the
foot says which engine is running.

**Dropping.** A file or a folder can be dropped on the window, whatever page it shows. A paper goes
in the form of an audit, with what is dropped beside it as the analysis outputs, and the person
starts the audit. A folder, or a `paper.yaml`, is opened as a project. On the page of the audit, a
folder or a file that is no paper is added to the outputs, and so is an `.md` file where a paper is
named already or dropped with it, since the engine reads numbers from one. Another paper dropped
there takes the place of the one before, and of its outputs. Where the app cannot tell what is
meant, as with two papers, it says what it takes and does nothing. While something is held over the
window, the window says what can be dropped. Nothing is taken while the app is asking something. The
shell gives the window the paths and which are folders, and opens nothing.

**Audit a paper.** Choose a paper, and the analysis outputs if there are any: by a button, or by its
path, which has to be whole, since the audit runs in the paper's own folder. These two and the
registry lookup come first, in the app's words. The engine's other options for `audit` are folded below, in its own. The lookup is off
until the person turns it on. The screen says what it sends and where, in the engine's words, and
asks again before the audit runs. Without it nothing is sent, and nothing is asked. While the audit
runs the screen names the step the engine says it is at (`read`, `numbers`, `words`, `lookup`,
`report`), with a button that stops it. Then the findings, with buttons to save the PDF report and
the commented copy of a Word file. The engine writes both during the audit, so the app asks for them
each time, and saving is a copy: nothing is audited or looked up twice.

The shell makes a temporary folder for these two files, one for each audit. It removes the folder
when the next audit begins and when the app ends. A folder that a crash left is removed when the app
starts again, and one that another running app uses is not touched. An empty one goes at the first
audit or start once it is a minute old, since another running app may be making it. To save, the
window says which of the two files. The shell has Windows ask where, and copies it: the window can
propose a name, and never a place. When Windows gives no folder, the paper is audited without the
files, and the screen says so, with what Windows said. Where the engine cannot write a file it was
asked for, one of these or another the person named, it gives the findings all the same and says
which (`not_written`, 0.2.575). The screen shows the findings, names each file that is missing with
the engine's reason, and offers to save those that are there.

**A project.** It is opened by its folder, or by one inside it. The screen shows what to do now
(`next --json`): the first thing at length, what comes after it folded, the questions only the
authors can answer, and the choices the engine puts, each with its effect. Then the stage the paper
is at, and the findings of the last check. A folder that is no project, that is not there or that
cannot be read is said to be, with the engine's reason, and is not checked. The project stays open
while the person is on another page, and a tool opened from it works in its folder.

The app watches the project's own folder. The one the person named is watched before the engine
first reads it. Where the project turns out to be above that one, or a large folder takes more than
a second to watch, what was read before is read again. When something in the folder changes, the
screen says so. Once all has stayed still for two seconds, the app looks again, so that a person who
works in another editor, or an agent that does, sees what the change did. Where files go on
changing, as while an analysis writes its log, it waits, and a button checks at once. It leaves out
`build`, `.git` and each folder named `.cache`: a check writes in the one that is where the paper is
built, and a project can call that place something other than `build`. A test holds the pinned
engine to writing nowhere else. The first check in such a project makes that folder, which is heard
as a change, so one more follows it. A check takes about 25 seconds on the engine's own small
example. So the last findings and the last next step stay on the screen, each marked as from before
the change until the new one comes. A change during a check does not stop it, or it would never end
for a person who saves often: another follows it.

One run gives both the findings and what to do now: `check --next --json`. The app asks for it where
the engine's own description of `check` has `next`. An engine without it is asked twice, `next`
first when a folder is opened and `check` first after a change, and each takes about as long. A
folder that `check` cannot read gives no findings, and there `next` says why: that it is no project,
or what is wrong in it. A folder with no project in it is asked for that alone, and checked once it
has one. Any other that is no project yet, as one that names only the authors, is checked first at
each look: it may be one by then. Where the one run comes to its end in a project with nothing to
read, the app asks for `next`, and then for `check` alone if `next` says that it is a project, or came
to its end with nothing to read either. So the findings can be shown even where what to do now cannot
be said.

In a folder on another computer Windows hears of a change only from that computer, and not every one
tells. There the app compares the dates and sizes of the files every 15 seconds, and goes on doing
so where that computer is away for a while. Where a folder cannot be watched, the screen says so,
and it is tried again every 15 seconds and at the next look. In a folder that is no project, which
can be any folder, only what is added to it or taken from it makes the app look again.

The engine runs one job at a time in a paper, for every window of the app and for an AI agent's tools
(0.2.581). A command typed at a terminal takes no part in this. While a tool of an AI agent's runs
there, through the engine's `mcp`, a job waits and goes next: where the page shows a job of the
person's, it says that it has not started, and for what it waits. A button that stops it ends the wait
too, and the page then says that nothing was run. The reading that follows a declaration, or a change
to the list of models, can wait as well, and the page does not say then that what was asked has not
started. Where another window has the paper, a job is refused, and the page says that it is not one of
this window's.

In the app's own window, a command the person starts, on any page, stops the app's own run, waits for the
engine to say that it has ended, and goes first. The run that was stopped is made again once nothing of
the person's runs, and the screen says that the app waits. A command that ran while the app did nothing
makes it look again only by the files it changed.

**Building the paper.** A button on the project's screen leads to a page of its own. The engine runs
its checks first and builds nothing where one fails. The build is made with `--offline`, the
citations as plain text. Live Zotero citations are a choice beside it, and are asked about each time:
for them the engine downloads Better BibTeX's pandoc filter from GitHub, once a project, and pandoc
runs it. What such a build may do on the web is said in the question, in the engine's words. Any other
fetches nothing (0.2.577): a picture that the paper names by a web address, or a citation style that
needs another which is not there, stops it, and the page has the engine's reason, which names it. Were
the engine to say that a build with plain citations may fetch something, the page would show it above
its button.

The page shows what `build --json` says, which the engine gives however a build ends (0.2.575). It
lists each file that was made, the paper first, what it is and whether checks were failing when it
was made. A button opens a Word file or a PDF in the program Windows opens such a file with, and
another shows it in its folder. A web page the engine wrote is shown in its folder alone. Whether the
paper can be sent is the engine's `sendable`, with its reasons where it is not, and the stage it was
checked for: the page never works that out from anything else. What the checks found is in the same
view as after a check. The page says that nothing must be fixed only of a paper that can be sent.
Where LaTeX stopped, for one, it says so of what is listed alone, and leads to the reason. An
object of which the app cannot read a part is not shown in part: the page says so, and what the
engine printed is in view.

Where the engine says what would work in place of a build that stopped, the page has a button for it:
a draft all the same where checks fail (`--skip-checks`), and citations as plain text where Zotero is
not ready, or may not be. The engine's own sentence stands above it, since it can hold in one case
alone ("If Zotero is not running"). Each is in all else as the build that stopped was. The engine
puts UNCHECKED in the name of a draft, and not in that of a Word file of supplementary material,
which the page says.

A build that is stopped, or that ends at its time limit, gives no such object. The page then says that
a document may have been replaced, unless the build was still at its checks, the first of the steps
the engine says. What it had written is not offered.

A build replaces the documents of the one before, or removes them. The engine first copies a Word file
that was changed since it was built, or may have been, under a name no build writes over. The page
says so before a build. After it the page lists each copy with the engine's words for it, and opens
the tool `import` with the copy filled in where the engine can bring its edits into the project. A
PDF is not copied, and the page says that too. After a build that came to where it writes, the app
looks at the project again, since what a check says of the document has changed.

**Findings.** One view for `check`, `audit` and `compare`. Each finding shows whether it must be fixed
now, what it says, where it is, what to do about it, and the skill or command that answers it: the
finding's own `route`, and nothing where that is `null`, as in a comparison or in an audit for an
editor, whose paper may have been sent in confidence and is for no agent. They can be filtered by gate
and severity. A finding is recognised from one run to the next by its key, so the view can say what is
new and what is gone. The engine makes the key of the finding's sentence, so all that stands in a
sentence the person has changed is new, and the view says that. It never says that a paper is right:
it shows the engine's own statement of what was checked and what was not, the stage a check was made
for, and how much was read, compared and set aside.

**All tools.** Every command of the engine, under the nine stages of the work the engine names. The
stages are those of the features that name the command, and a command with features in two stages,
as nine have, is listed under both. Each opens a form drawn from its arguments: a switch for a flag,
a list for a fixed choice, and a field for a path with a button for the window the engine's word for
it calls for: a file to read, a folder, or a file to be written. A number past the limits the engine
gives is refused in the form. Beside the form stands the same command as it is typed at a terminal,
in PowerShell, with the folder it runs in. The engine writes it as the form is filled in, and runs
nothing for it. What gives the person's yes is not in it, since at a terminal the engine asks by
itself. The engine is not told the folder for it: it would look there at each pause in typing, and
would answer only after up to 43 seconds where the folder is on a computer that is away (measured on
2026-12-25). After a run the screen shows what the command printed and whether it succeeded. A
command that needs an answer typed at a terminal, as `deposit --publish` does, refuses in a job. The
app says so before it runs, and shows what the engine says then. A command added to the engine is
here the day the app pins that engine. Three commands are shown and explained but not started, since
each waits for a program at the other end: `serve`, `lsp` and `mcp`.

**Settings.** The AI providers and their keys; the programs on this computer, through `doctor`, with
looked at when the person asks, since `doctor` may ask a package manager over the network, and with
the plan shown and agreed before anything is installed; what leaves this computer, and when; the
versions and the licences.

Every string of the app goes through the catalogue in `locales/`. What the engine says (a finding, a
command's help, what it printed) is shown through one component that marks it as the engine's, and
what is the person's (a file's name, a project's title) through another. A test draws each screen in
an invented language and fails on a word that is neither from the catalogue nor marked.

## Asking the person

A job has nobody at its prompt, so the app asks on its own screen, and starts the job, with the
engine's flag for a yes where it has one, only after the person's click. Three kinds of thing are
asked about, and All tools asks about two more (below):

- **Something would leave the computer**: a manuscript sent to a provider, references sent to a
  registry. The question names what is sent, to whom, and what the engine records of the provider's
  terms.
- **Something would be installed**: the engine's plan is shown, and the yes carries its fingerprint.
- **Something only an author may do**: approve, sign. No assistant or automatic run reaches these
  buttons.

The engine says of each command what it may do beyond the paper's folder: send something, install
something, do what only a person may, ask at a terminal, or run code that is not the engine's. It
says each in a sentence, with the arguments it depends on. The app keeps no list of its own: that
would be a rule of the app's, and wrong the day the engine adds a command. All tools works out what
applies to the values filled in, by the engine's own rule, which a test holds it to. Where nothing
does, the tool runs at once. Where something does, the app asks first, with the engine's sentence
under the app's words for its kind, and shows what was filled in.

What the engine does not say is never taken for nothing. The app asks, and says what it does not
know, before a command or an argument the engine says nothing of, before a kind of effect it has no
words for, and where it cannot read what an effect depends on.

A flag that gives the engine the person's yes is not in the form. The app gives it once the person
has said yes to what it is for, and never otherwise. Where the flag answers something the command
asks as it runs, as `deposit --reserve-doi` asks whether to write the DOI into `paper.yaml`, the
person answers that by a switch in the same question. It starts off, and the rest runs without it.
`doctor`'s is no flag but the fingerprint of a plan the person has seen, and stays a field of the
form. The screens the app makes for a command (`check`, `next`, `audit`, `build`, `doctor`,
`review`) are written knowing what it does, and ask where it does one of the three. The app starts
nothing by itself but `check` and `next`. On the engine's example each opened one connection, to Zotero
on the same computer (watched on 2026-12-23).

## The map and the parity test

`engine/app-map.json` lists each command, gate, feature, code and start of a code, and says how the
app shows it: `screen` or `generic`. At engine 0.2.581 that is 57 commands, 17 gates, 107 features,
894 codes and one start.

The test starts the pinned engine, sends `parity` with the map, and fails on any `missing` or
`unknown` item. Its own failing cases take one name of each kind out of the map, then add an
invented one, and expect exactly those to be reported. `npm run map` adds what is missing as
`generic` and lists what is unknown; a person decides what gets a screen and removes what is gone.

A second test holds what a screen of its own sends to the engine's schema for that command, so a
renamed option fails here before anyone meets it.

A capabilities document whose `version` is not the one the app knows is refused. The app then says
which engine it was made for and which it found, and draws nothing from the document.

## How the engine is bundled

**Python** is python-build-standalone 3.13, the "install only, stripped" build (22 MB). The engine
supports 3.10 and later, and its CI tests 3.13 first. It is laid out as a virtual environment is:
Python in `python/` with a `pyvenv.cfg` beside it, and the packages in `Lib/site-packages` next to
that folder. The file says `include-system-site-packages = false`, so packages the person has
installed for another Python are not read. Tried on 2026-12-23: the engine starts and runs a job
from this layout, and a script run by the same Python still imports a file beside it. A
`python313._pth` file, the usual way, failed both: that script could not find the file, so `verify`
would have failed in the app and passed at a terminal, and the person's own packages were still
read. The shell also takes `PYTHONHOME` and `PYTHONPATH` out of the engine's environment, since they
name another Python's files. Two limits follow. An analysis that finds its own module through
`PYTHONPATH` passes `verify` at a terminal and not in the app. And Windows' registry can name
folders that every Python 3.13 reads, which this layout does not stop: it is on the list tried by
hand before each release.

**The engine** and what it needs come from PyPI. `engine/pyproject.toml` names one release,
`manuscript-guard[editor]`, and `engine/uv.lock` pins every package with its hash. Dependabot opens
a pull request when there is a new one, once a week, and the parity test says what it adds.

**Python, pandoc and poppler** are pinned by version and SHA-256 in `engine/programs.json`. pandoc
is the version the engine's own tests use. Of poppler, only the three programs the engine calls and
the libraries they load are carried, 57 MB unpacked out of 122, and its language data, 13 MB.
Without that data `pdftotext` read nothing from a Japanese PDF whose characters are coded in a table
the file does not hold; with it, it read the text (tried on 2026-12-24). The shell puts pandoc's
folder first on the engine's PATH and names poppler's `pdftotext` in `MANUSCRIPT_GUARD_POPPLER`. The
engine asks that one first where each word of a PDF is. It reads a PDF's lines with the first
`pdftotext` on PATH that works, and with the app's where there is none. So on a computer that has
another, such as MiKTeX's, the lines are read by that one, as at a terminal, and an audit may find
something else than on a computer that has none. Whether the app's should come first there is the
engine's to decide.

**Size.** 108 MB to download and 402 MB once installed, as measured on 2026-12-24. pandoc is 231 MB
of the second, and poppler 70. Python's compiled files, 29 MB, are made when the package is: the
installed folder is read-only, so Python could not keep them, and would compile every module again
at each start.

**The app fetches no program after the install but those the person agrees to**: what `doctor`
installs, and the pandoc filter of a build with live citations, which the engine holds to a recorded
hash. `npm run engine:bundle` prepares the folder at build time and checks the hash of all it
fetches. The engine never updates itself inside the app: a new engine is a new release of the app.
The Store's policy 10.2.2 (version 7.20, read on 2026-12-23) forbids a product to change what it is
described to do, or to add what breaks a policy, "through any form of dynamic inclusion of code"; an
engine that never changes between releases raises no question under it. The installer's pull request
holds the filter and `doctor`'s installs to that policy and to 10.2.3, on offering other software.

**Licences.** pandoc and poppler are under the GPL and run as programs of their own. The exact source of
both is published on a page of its own, whose address is in the package's `licences.txt`, beside every
licence it carries ([licences](licences.md)). The app is to show that file.

Rejected: a PyInstaller executable. It would hide the engine's Python in a program of its own, and
`serve` starts each job with that Python.

## Inside the package

Tried on 2026-12-24: the unsigned testers' package of [the package](installer.md), on Windows 11 Pro
10.0.26300, with WebView2 159, the engine 0.2.568, Python 3.13.5, pandoc 3.9.0.2 and poppler
26.09.0. A script drove the installed app through its window, on an invented paper in a folder under
Documents, with only Windows' own folders on PATH. The same script had first driven the same build
outside a package.

**What works as it does outside.** The window opens, from the Start menu too. The engine starts and
answers. `verify` runs a Python analysis with the app's Python. `build` makes the Word file with the
app's pandoc. `audit` reads a Word file, writes its report as a PDF, and reads that PDF with the
app's `pdftotext`. The app reads and writes in the paper's folder. After an ordinary close no engine
is left.

**Where Windows puts what is written.** The app's own programs, its Python among them, are inside
the package. The programs of the computer that they start are not: R and PowerShell were tried.

|                                          | the app's own programs               | the computer's programs |
| ---------------------------------------- | ------------------------------------ | ----------------------- |
| the paper's folder, Temp                 | the place itself                     | the place itself        |
| the home folder                          | the place itself                     | not tried               |
| `AppData\LocalLow`                       | the place itself                     | not tried               |
| `AppData\Roaming`                        | a private folder of the package      | not tried               |
| `AppData\Local`                          | a private folder of the package      | the place itself        |
| the registry, under the person's own key | private to the package               | not tried               |
| the Credential Manager                   | the person's own, seen by other apps | not tried               |
| the app's installed folder               | refused: it is read-only             | not tried               |

- The private folder is `%LOCALAPPDATA%\Packages\<the package's name>\LocalCache`. The engine keeps
  its crash reports under `AppData\Local`, so a report's path as the app says it is not where the
  Explorer finds the file: the app must open the report itself.
- R's own library is under `AppData\Local`, and R started from the app writes to the place itself.
  So an R package installed from the app should be found by RStudio too. `doctor`'s installs
  themselves are still to be tried.
- Removing the app asks for no administrator and takes the private folder with it. What R wrote
  stays, and so does a key in the Credential Manager: the privacy page has to say so, and Settings
  is where a key is removed.

**Stopping a program of the computer's.** Windows starts such a program outside the package, and in
doing so takes it out of the app's job object and of the engine's. So, with the engine 0.2.568, an R
analysis went on after Stop, though the app said that it was stopped, and after the app had crashed.
One left running wrote into the folder that the next trial had just made. Outside a package both ended
it. Two ways to put it right were tried from inside the package, and with each of them the program
ended with the one that had started it:

1. **The engine puts each program it starts in a job object of its own**, before that program's
   first instruction, and holds the only handle to it. Nothing else changes for R.
2. The shell starts the engine with the process attribute that keeps all it starts inside the
   package (`PROCESS_CREATION_DESKTOP_APP_BREAKAWAY_DISABLE_PROCESS_TREE`). It is a smaller change,
   and what R writes under `AppData` then becomes private too: a package installed from the app
   would be missing from RStudio, and lost when the app is removed.

**Decided by Basile on 2026-12-24: the first**, for each outside program that runs long. R keeps its usual
library. The engine has it since 0.2.573, for an analysis, LaTeX and an install.

Tried in the installed package on 2026-12-25, with R 4.6.1 and with LaTeX from MiKTeX and from TinyTeX:
Stop, and a crash of the app, ended them at once with all they had started. An analysis and a paper left
to run to their end gave what they give at a terminal. `tests/e2e/stop.test.ts` tries it again on GitHub,
in the workflow "Package", with a program that takes R's place.

**What Stop still leaves running inside the package** is a program of the computer's that no job object
holds: one that ends by itself, such as `git`, and one that an analysis written in Python starts, R for
instance. The second was seen with the app's Python alone, not through `verify`. R's own children are held.

**The first starts are slow on a busy computer.** On a computer that other work kept fully busy, the
engine was ready 210 seconds after the first start, 152 after the second, then 35 and 33. The same
build outside a package, started in turn with the last three, took 53, 33 and 30. The first answer
opens about 640 files, and the first reading of a file cost from 70 to 130 milliseconds. With the
compiled code of all modules in one file the answer took 6 and 7 seconds, for 12 and 12. On GitHub's
computer, which does nothing else, the engine of a package just installed was ready in 2 seconds. So
the one file waits until a tester finds the start slow.

**Windows 10** cannot install the testers' package, whose manifest asks for Windows 11, the first to
take an unsigned one. Whether the Store's package takes Windows 10 is not decided.

**Not tried yet**: a package signed by the Store, `doctor`'s installs, a folder that
OneDrive keeps, the file dialogs, and an update of the app while it runs.

## The shell

The shell is Rust, and thin. It starts the engine, passes messages between it and the window, opens
the file dialogs, keeps the keys and watches the project folder. It knows nothing of what a message
means beyond its frame, but for the one it puts a job's keys in ([below](#settings-and-keys)).

- **Messages.** The shell reads and writes the `Content-Length` frames. In the window,
  vscode-jsonrpc (MIT) speaks JSON-RPC over them. The tests give the same client a real engine's
  standard input and output, with no shell between.
- **Starting.** The first answer took from 16 to 34 seconds on a busy computer. The window opens at
  once and says the engine is starting. An engine that cannot start, or that stops, is said in plain
  words, with its log to hand and a button that starts it again. Before a new engine starts, the old
  one's job object is ended: an engine that is killed leaves its jobs running, and the new one would
  not know that they hold the folder.
- **Ending.** The shell closes the engine's input, which `serve` takes as `shutdown` and `exit`
  together: it stops its jobs and ends. The engine also runs in a Windows job object, so if the app
  crashes, the engine and its jobs end with it. In the Store's package this holds for an analysis
  itself, LaTeX and an install, and not for every program of the computer's: see "Inside the package".
  On an ordinary close the job object lets go first, so a browser the engine opened for the person
  stays open.
- **What the window may do.** Tauri refuses what its capabilities file does not name. The window
  gets the engine's messages, the file dialogs, opening a file or link the person clicked, and the
  settings. It has no shell command and no network: its content policy allows its own files only.

## Settings and keys

- **Settings**, which are the recent projects for now, are one JSON file in the app's own data
  folder. Nothing about a paper is kept there except its folder's path. The file is written beside
  itself and then put in place, so that it is whole however the app ends. One that is damaged is
  begun anew, and one that cannot be read is left as it is, with what Windows said on the screen.
- **API keys** go in the Windows Credential Manager, through the keyring project's own two crates
  (`keyring-core` and its Windows store): the `keyring` crate, which joins them, says it is not for an
  app that chooses how a key is kept. Windows would let a key follow the person's profile to other
  computers, and the app keeps it on this one. Once typed, a key is never given back to the window:
  Settings shows that there is one, and offers to replace or remove it. A key is in no file, log or
  project.
- **A key is kept for an address**, not for a provider's name alone. Moonshot's two services, inside
  and outside mainland China, share a name for their key and are at two addresses, and a paper that
  comes from a co-author can name any address for a provider it adds. So the engine is given each key
  with its address, and uses it at that address alone, whatever the paper says by then
  (manuscript-guard #1252).
- **A key reaches only the job that needs it.** The engine's `run` takes the keys of one job, and
  gives them to no other, to no analysis and to no environment. The window sends the request with the
  variable and address of each, and the shell adds the key. This is the one message the shell reads.
  It adds a key to no other, nor to a run without `agreed`, the fingerprint of what the person said
  yes to: the engine sends nothing else. It refuses a request that is not written as JSON-RPC has it,
  since an engine writes such a one in its log, and the window shows the log.
- **Another program of the same person can ask Windows for a key**, as for any other in the Credential
  Manager. That includes an analysis script of a paper, which runs as the person when `verify` runs
  it: it is given no key, and can ask for one. The app does not claim to prevent it.
- **OpenRouter's sign-in** opens its page in the person's browser. The shell listens on a port of this
  computer for the browser to come back, changes the code it brings for a key (OAuth with PKCE, as
  OpenRouter's guide has it) and puts the key in Windows. The window is told that it is done. Only a
  request with the `state` of this sign-in ends it: any page and any program can make another. By its
  guide OpenRouter gives no `state` back where the person refuses, so a refusal is said in the
  browser, and the person presses Stop waiting. The shell listens at 127.0.0.1 and not at `[::1]`,
  where another program could take the browser's return: it could spoil the sign-in, and the code it
  got is worth nothing without the secret that stays in the app.
- **Ollama** is asked at its own address on this computer, `localhost:11434`, for its version and its
  models, which Settings shows and a person adds to a paper from. One that Ollama passes on is marked,
  since a text would leave the computer. Where a paper's own models run is not taken from this: the
  engine asks the same Ollama for itself (0.2.577), and what it was told is what a panel is made from.
- **The window opens a page** only where a provider says what it does with what it is sent: the
  pages the engine gives, and no other page of the same sites, since a link that a paper's author
  chose could open OpenRouter's own question whether to make a key. A test holds the list in
  `src-tauri/capabilities/main.json` to them.
- **A panel sends what the person was shown, on their yes, and once.** The engine makes the requests
  and sends none (`review --run --dry-run --json`, manuscript-guard #1253). The page shows what each
  holds, whom it goes to and which models read, how much, and what each provider says of a text.
  Nothing can be sent while the engine says why not, or while a key is missing. Where Ollama has not
  said where a model runs, since it is off or does not have the model, what would be sent is shown all
  the same: the page says that it is not known whether the text stays, gives the terms of those who may
  read it, and has a button to ask again once Ollama is started. Nothing is sent until then, not even to
  the other providers (Basile, 2026-12-27). Where another model of Ollama's is known to leave, the
  engine says of Ollama as a whole that it passes on what it is sent, so the page goes by each call: it
  says that some of the text leaves and that some is not known, and not of both what holds for one. The
  question says the
  paper's folder, the files, the providers, their models and their terms again, and its first button
  is Not now. A yes carries the engine's fingerprint of what was shown, so
  a paper changed since is not sent. What was agreed to is then used up: the next run is shown and
  asked about anew. A run goes on while the person is on another page. Stopping it calls nothing back,
  and the page says so.
- **Who reads is the paper's own list**, `review.models` in its `paper.yaml`. The page shows it as the
  engine reads it (`review --providers --json`, in the paper's folder), with what each provider does
  with a text. A person adds a model or takes one off, and the engine writes that at once
  (`set review.models`), which keeps every other line and sends nothing. The engine writes the whole
  list, so the app reads it again just before, and changes what it holds by then. The engine takes the
  nearest folder upwards that has a `paper.yaml`, so the page names the paper the list is of, and a
  change is not made where the engine finds another paper by then than the one shown. The app has no
  catalogue of a provider's models, since asking for one would send the provider the key: the person
  types the name, or chooses one that Ollama has on this computer. Whether a model of Ollama runs on this
  computer is what the engine says, which asks Ollama: a person can give a model of its servers any
  name. The page says it with the engine's reason where it is not known, and with whom it goes to where
  it leaves. What would be sent is asked for later than the list, and Ollama can have been started or
  stopped in between. Where the two do not agree, a place is not known, Ollama passes a text on or the
  list could not be read, the list is read again before what would be sent is shown, and Ollama is
  looked for again for the form. That a change was not made is still said then, as long as it holds. A
  list that cannot be read again, or a folder that is in no paper any more, leaves the form there with
  what is filled in and the paper it was of, and nothing of what was said of each model. A name that is
  typed stays too, once Ollama is found to run: what it has is then listed above the field, and not
  offered in its place. Before a model is on the list, the form says only that it may leave, marks one
  that Ollama says it passes on, and says nothing of what is then done with a text. What was shown of
  the last list is taken away once a person changes it.
- **A paper can come from somebody else, and its settings with it.** A provider the paper adds is at an
  address its author chose. The page and the question say so and give the address, and the question
  has it last, beside its buttons. The author chose the name of its key's variable too, which could be
  that of any secret in the person's environment, so what the engine finds there counts only for the
  providers it knows: for another, the person gives the app the key. The engine refuses a paper whose
  settings would read or write outside its folder.
- **The window may use the key commands only with an engine that has all of this.** The pinned
  engine has it since 0.2.575. The commands are allowed with Settings, the first page that uses them.
- **The paper's own files stay the record**, as the engine keeps them. The app writes none itself.

## The providers' terms

What each provider's own pages said on 2026-12-24, for an account with a key and no agreement of its
own. The engine records this with each page's address (`review --providers --json`,
manuscript-guard's `docs/review-panel.md`), and the question before a panel shows it from there, with
the day. So this table is for whoever works on the app, and is not shown to anyone. The terms are read
again, in the engine, before each release.

| Provider                        | Trains on what it is sent                                                                                       | Keeps it                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| OpenAI                          | No, unless the person opts in                                                                                   | Up to 30 days                                                             |
| Anthropic                       | No, unless the person opts in                                                                                   | Up to 30 days; what it flags, up to 2 years                               |
| Gemini                          | Yes on a project with no billing account, where people may read it too; no with billing                         | 55 days                                                                   |
| Mistral                         | It may on the free plan, until the person opts out; its pages do not say what holds by default on pay-as-you-go | As long as the agreement runs, and 30 days more                           |
| DeepSeek                        | Yes; no way to refuse is said to cover the API                                                                  | As long as it says it needs, in mainland China                            |
| Moonshot outside mainland China | Yes, unless arranged otherwise with it                                                                          | As long as it says it needs                                               |
| Moonshot in mainland China      | Yes; no way to refuse was found                                                                                 | As long as the service needs it, in mainland China                        |
| OpenRouter                      | Not itself; some of the providers it passes requests to do                                                      | Not by default; the provider it passes a request to follows its own terms |
| Ollama's cloud models           | No                                                                                                              | Not beyond the request, it says                                           |
| Ollama on this computer         | No                                                                                                              | Nothing leaves the computer                                               |

- **Claude takes an API key only.** Anthropic does not permit an app made by somebody else to offer
  its subscription's sign-in
  ([its page](https://code.claude.com/docs/en/legal-and-compliance)).
- **No page speaks of an app that uses a person's own key on their own computer.** OpenAI, Mistral and
  Moonshot forbid passing a key to a third party, and DeepSeek asks that none be put in code a user
  can read. The app fits both: whoever makes it never receives a key, and the window cannot read one.
- **Not settled: Gemini in the European Economic Area, Switzerland and the UK.** Its terms let an
  "API client" offered to users there use the paid service only, and do not say whether an app where
  each person brings a key is one. The question already says what a key with no billing account means.
- **Where a provider trains on what it is sent**, or may, the question says so before the yes, in the
  same place for every provider. The app does not refuse the provider: the choice is the person's,
  and their data custodian's where the paper names one.

## What 0.1 needs from the engine

Found while writing this page, and sent to the engine's coordinator. None holds up the scaffold.

Since 0.2.574 `run` gives a key to one job alone, which Review panel uses, and `verify` runs a
Python analysis with the project's own `.venv` where it has one, which asks nothing of the app.

Since 0.2.575 the audit reads no report it wrote itself as an output of the paper, so a file of
`--cited`, `--report-draft` or `--letter` kept beside the paper hides nothing from the next audit. It
gives its findings where a file it was asked for could not be written, and names that file
(`not_written`). The document lists every code `audit` and `compare` print, and each finding says what
answers it (`route`), which for a paper outside a project, or one sent in confidence, is not what
answers its code.

The same release gives `review --providers` and `review --run --dry-run` a `--json`, with what the
question put to the person needs: what is sent, to whom, and on what terms. Nothing found while
writing this page is missing at 0.2.575.

Since 0.2.576 the engine answers everything else while it looks for a command's folder on a computer
that is away. Before, nothing was answered until Windows gave up on it.

Since 0.2.577 the engine asks Ollama where each of a paper's models runs, so one of its servers' that a
person gave another name is not said to stay. Both documents went to `/2` for it: where a call goes can
be `not-known`, and each model says where it goes and on whose terms. A build with plain citations
fetches nothing.

## How it is tested

Tests are written first. Each promise has a case that shows it can fail.

| What                                                                                                                             | With                                         | Where               |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------- |
| The screens and the client, against a stand-in engine                                                                            | Vitest, Testing Library, axe-core            | Linux and Windows   |
| Parity, the document's version, each screen's calls                                                                              | Vitest, against the pinned engine itself     | Linux and Windows   |
| Frames, starting and stopping the engine, settings, keys                                                                         | `cargo test`                                 | Windows             |
| The app itself: it opens, the engine answers, a paper is audited                                                                 | Playwright, joined to the app's own WebView2 | Windows             |
| The installed app on a computer with no Python, under a Japanese user name, in a OneDrive folder, and beside another Python 3.13 | By hand, from a list                         | Before each release |

The example papers in the tests are invented.

CI has two jobs for a pull request, one on Linux and one on Windows, and runs nothing on a draft.
Types are checked by TypeScript, and Biome formats and lints. A string written straight into a
screen fails the lint.

## The order of the pull requests

1. This page.
2. The scaffold: the shell starts the engine, asks for `capabilities`, refuses a version it does not
   know, and passes the parity test in CI. One screen says what was found.
3. The screen for any command, and All tools.
4. The findings view.
5. Audit a paper.
6. Check a project: its screen, and then the recent projects and dropping a file or a folder on the
   window.
7. Build.
8. Providers: keys, Ollama found on the computer, OpenRouter's sign-in, and the review panel. Each
   provider's terms are read again first.
9. The installer: the bundled engine, the MSIX, the testers' build, the privacy and code-signing
   pages, and the steps for the Store that are Basile's to do.

The installer is last, and it held the largest unknown: whether the engine and the programs it
starts run from inside an MSIX, and where Windows then puts what they write to the user's data
folder. Microsoft's page does not settle it for an app such as this one. So a package was made and
tried first, and "Inside the package" says what it showed. Tauri makes no MSIX itself (its own
guide, read on 2026-12-23). The package is made with `makeappx`, from the Windows SDK. The Store
signs what it publishes, and asks no fee of an individual developer.

## Not in 0.1

An editor, the built-in assistant, coding agents, the wizard that starts a project, macOS and Linux,
and any language but English. Starting a project can still be done from All tools, with `init` and
`setup`.
