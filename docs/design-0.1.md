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

## Basile's answers of 2026-12-23

Each was put to him in a question box with the recommended option first. The words in quotation
marks are the option he chose.

1. **The screens are built with "React + React Aria".** React Aria Components are Adobe's
   (Apache-2.0). They have no look of their own, and carry their own words in 34 locales, French,
   Japanese and Simplified Chinese among them (counted in react-aria 3.54.0), which 0.6 needs.
   Rejected: shadcn/ui (its words are ours to translate, each copied component ours to maintain,
   and it brings Tailwind), Fluent UI (foreign on macOS and Linux at 1.0), Svelte (fewer accessible
   components, fewer contributors).
2. **The look is "A. The project's own".** The colours and type of the engine's audit page: warm
   paper, navy, teal, serif titles, with a dark version. Rejected: Windows' own look, and a plain
   black and white one.
3. **The installer carries "Everything".** Python, the engine, pandoc and poppler, so that audit,
   check and build work with no network and nothing more to install. Rejected: Python and the engine
   only, with pandoc and poppler offered through winget at first need.
4. **The app sends home "Nothing at all".** No usage counts, no crash reports, no check for a new
   version. Rejected: a version check, or usage counts, that a person could turn on.
5. **The engine's other commands are on an "'All tools' page"**, always in the menu, in the
   engine's own order of the work. Rejected: behind an "Advanced" switch, or left out until each has
   a screen.
6. **Rust may be installed on his computer**: "Yes, install it". It is there for development. The
   app's users never need it.

## The screens

A menu on the left holds Start, the open project, All tools and Settings.

**Start.** Three ways in: audit a paper, open a project, or go on with a recent one. A line at the
foot says which engine is running.

**Audit a paper.** Drop or choose a paper, and the analysis outputs if there are any. The options
come from the engine's description of `audit`, the common ones first. The registry lookup is off
until the person turns it on, and the screen says what it sends and where. While the audit runs the
screen shows the steps the engine says (`read`, `numbers`, `words`, `lookup`, `report`) and a button
that stops it. Then the findings, with buttons to save the PDF report and the commented copy of a
Word file.

**A project.** The stage the paper is at, the next step (`next --json`), the findings of the last
check, and a button that builds the paper. The app watches the project's folder. When a file
changes and then stays still, it runs `check` again, so that a person who works in another editor,
or an agent that does, sees what the change did. A check takes about 25 seconds on the engine's own
small example, so the last findings stay on the screen, marked as from before the change, until the
new ones come. The engine runs one job at a time in a folder: a command the person starts cancels
the app's own check, which runs afterwards.

**Findings.** One view for `check`, `audit` and `compare`. Each finding shows whether it must be
fixed now, what it says, where it is, what to do about it, and the skill or command that answers it
(the engine's `route`). They can be filtered by gate and severity. A finding is recognised from one
run to the next by its key, so the view can say what is new and what is gone. It never says that a
paper is right: it shows the engine's own statement of what was checked and what was not.

**All tools.** Every command of the engine, under the nine stages of the work the engine names.
Each opens a form drawn from its arguments: a switch for a flag, a list for a fixed choice, a file
or folder picker for a path. Beside the form is the command line the engine will run; after it, what
it printed, and whether it succeeded. A command added to the engine is here the day the app pins
that engine. Three commands are shown and explained but not started, since each waits for a program
at the other end: `serve`, `lsp` and `mcp`.

**Settings.** The AI providers and their keys; the programs on this computer, through `doctor`, with
the plan shown and agreed before anything is installed; what leaves this computer, and when; the
versions and the licences.

Every string goes through the catalogue in `locales/`. A test draws each screen in an invented
language and fails on a word that did not come from the catalogue.

## Asking the person

A job has nobody at its prompt, so the app asks on its own screen, and gives the engine the flag
that says yes only after the person's click. Three kinds of thing are asked every time:

- **Something would leave the computer**: a manuscript sent to a provider, references sent to a
  registry. The question names what is sent, to whom, and what the engine records of the provider's
  terms.
- **Something would be installed**: the engine's plan is shown, and the yes carries its fingerprint.
- **Something only an author may do**: approve, sign. No assistant or automatic run reaches these
  buttons.

## The map and the parity test

`engine/app-map.json` lists each command, gate, feature, code and start of a code, and says how the
app shows it: `screen` or `generic`. At engine 0.2.568 that is 55 commands, 17 gates, 101 features,
775 codes and one start.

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
supports 3.10 and later, and its CI tests 3.13 first. A `python313._pth` file beside it keeps this
Python from reading the computer's own Python packages and settings, and is not passed on to the
programs it starts, as an environment variable would be.

**The engine** and what it needs come from PyPI. `engine/pyproject.toml` names one release,
`manuscript-guard[editor]`, and `engine/uv.lock` pins every package with its hash. Dependabot opens a
pull request when there is a new one, once a week, and the parity test says what it adds.

**pandoc and poppler** are pinned by version and SHA-256 in `engine/programs.json`. pandoc is the
version the engine's own tests use. Of poppler, only the three programs the engine calls and the
libraries they load are carried: 57 MB unpacked, out of 122. The shell puts pandoc's folder first on
the engine's PATH and names poppler's `pdftotext` in `MANUSCRIPT_GUARD_POPPLER`.

**Size.** About 90 MB to download: Python 22, the engine and its packages 5, pandoc 41, poppler 21,
and the shell's few. This is the sum of the parts as measured on 2026-12-23. The installer has not
been built yet.

**Nothing is fetched after the install.** `npm run engine` prepares the folder at build time and
checks every file's hash. The engine never updates itself inside the app: a new engine is a new
release of the app. The Store requires as much. Its policy 10.2.2 (version 7.20, read on
2026-12-23) forbids changing what an app does "through any form of dynamic inclusion of code".

**Licences.** pandoc and poppler are under the GPL and run as programs of their own. Each release
publishes the exact source of both beside the installer, and the app lists every licence it carries.

Rejected: a PyInstaller executable. It would hide the engine's Python in a program of its own, and
`serve` starts each job with that Python.

## The shell

The shell is Rust, and thin. It starts the engine, passes messages between it and the window, opens
the file dialogs, keeps the keys and watches the project folder. It knows nothing of what a message
means beyond its frame.

- **Messages.** The shell reads and writes the `Content-Length` frames. In the window,
  vscode-jsonrpc (MIT) speaks JSON-RPC over them. The tests give the same client a real engine's
  standard input and output, with no shell between.
- **Starting.** The first answer took 16 seconds on a busy computer. The window opens at once and
  says the engine is starting. An engine that cannot start, or that stops, is said in plain words,
  with its log to hand and a button that starts it again.
- **Ending.** The app sends `shutdown` and `exit`, which stop the engine's jobs. The engine also runs
  in a Windows job object, so if the app crashes, the engine and its jobs end with it. On an ordinary
  close the job object lets go first, so a browser the engine opened for the person stays open.
- **What the window may do.** Tauri refuses what its capabilities file does not name. The window
  gets the engine's messages, the file dialogs, opening a file or link the person clicked, and the
  settings. It has no shell command and no network: its content policy allows its own files only.

## Settings and keys

- **Settings**, such as the recent projects and the window's size, are one JSON file in the app's
  own data folder. Nothing about a paper is kept there except its folder's path.
- **API keys** go in the Windows Credential Manager, through the `keyring` crate. Once typed, a key
  is never given back to the window: Settings shows that there is one, and offers to replace or
  remove it. A key is in no file, log or project.
- **A key reaches only the job that needs it.** The engine reads keys from its environment, and a
  job has the environment of `serve`, so a key given to `serve` would also reach an analysis script
  that `verify` runs. See the next section.
- **The paper's own files stay the record**, as the engine keeps them. The app writes none itself.

## What 0.1 needs from the engine

Found while writing this page, and sent to the engine's coordinator. None holds up the scaffold.

| Needed by | What is missing at 0.2.568 |
|---|---|
| Findings | `check`, `audit` and `compare` take `--json`, and the capabilities document names no schema for what they print. The second test above has nothing to hold the findings view to. |
| Providers | A way for `run` to give one job a key, so that no other job has it. |
| Providers | `review --providers` and `review --run --dry-run` print text only. The question put to the person needs what is sent, to whom, and on what terms, as data. |
| All tools | `verify` runs a Python analysis with the engine's own Python. In the app that is the bundled one, which has none of the packages an analysis uses. |

## How it is tested

Tests are written first. Each promise has a case that shows it can fail.

| What | With | Where |
|---|---|---|
| The screens and the client, against a stand-in engine | Vitest, Testing Library, axe-core | Linux and Windows |
| Parity, the document's version, each screen's calls | Vitest, against the pinned engine itself | Linux and Windows |
| Frames, starting and stopping the engine, settings, keys | `cargo test` | Windows |
| The app itself: it opens, the engine answers, a paper is audited | Playwright, joined to the app's own WebView2 | Windows |
| The installed app on a computer with no Python, under a Japanese user name and in a OneDrive folder | By hand, from a list | Before each release |

The example papers in the tests are invented.

CI has two jobs for a pull request, one on Linux and one on Windows, and runs nothing on a draft.
Types are checked by TypeScript, and Biome formats and lints. A string written straight into a screen
fails the lint.

## The order of the pull requests

1. This page.
2. The scaffold: the shell starts the engine, asks for `capabilities`, refuses a version it does not
   know, and passes the parity test in CI. One screen says what was found.
3. The screen for any command, and All tools.
4. The findings view.
5. Audit a paper.
6. Check a project.
7. Build.
8. Providers: keys, Ollama found on the computer, OpenRouter's sign-in, and the review panel. Each
   provider's terms are read again first.
9. The installer: the bundled engine, the MSIX, the testers' build, the privacy and code-signing
   pages, and the steps for the Store that are Basile's to do.

The installer is last, and it holds the largest unknown: whether the engine and the programs it
starts run from inside an MSIX, and where Windows then puts what they write to the user's data
folder. Microsoft's page does not settle it for an app such as this one. So once the scaffold
builds, a package is made and tried by hand, and what it shows is added here. Tauri makes no MSIX
itself (its own guide, read on 2026-12-23). The package is made with `makeappx`, from the Windows
SDK. The Store signs what it publishes, and asks no fee of an individual developer.

## Not in 0.1

An editor, the built-in assistant, coding agents, the wizard that starts a project, macOS and Linux,
and any language but English. Starting a project can still be done from All tools, with `init` and
`setup`.
