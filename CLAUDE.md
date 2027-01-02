# manuscript-guard-desktop

The desktop app of [manuscript-guard](https://github.com/BasileChretien/manuscript-guard) (the
engine): Tauri 2 with a TypeScript web interface, and the Python engine as a process the shell
starts (`python -m manuscript_guard serve`, JSON-RPC 2.0 in Content-Length frames over stdio, no
network port). Release 0.1 is "Audit and check", for Windows. The app is for scientists who do not
program, anywhere: assume nothing about their institution, journal, country or habits.

## Commands

Node 24, uv and Rust (`rust-toolchain.toml` has the version). First: `npm ci`, then `npm run engine`,
which installs the pinned engine in `engine/.venv`.

|                                                                    |                                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------- |
| `npm run app`                                                      | the app, reloaded as you edit it                                |
| `npm run lint`, `npm run format`                                   | Biome: check, or fix and format                                 |
| `npm run typecheck`                                                | the types                                                       |
| `npm run test:unit`                                                | the web side alone (`npm run coverage` holds it to 80 %)        |
| `npm run test:contract`                                            | the web side against the pinned engine: capabilities and parity |
| `npm run test:editor`                                              | the editor in Edge, whose engine draws the app's window         |
| `npm run try:editor`                                               | the same page, to try by hand                                   |
| `cargo test --workspace`, `cargo clippy --workspace --all-targets` | the shell; run `npm run build` once before                      |
| `npm run app:build && npm run test:e2e`                            | the built app, its window and its engine (Windows only)         |
| `npm run map`                                                      | after a new engine: adds what the map lacks, as `generic`       |
| `npm run package`                                                  | the testers' MSIX, from pinned downloads (`docs/installer.md`)  |

## Layout

- `docs/`: the design of each release, with the decisions and their dates. `design-0.1.md` first.
  `by-hand.md` has what only a person with a real account can try.
- `engine/`: the engine's pin (`pyproject.toml`, `uv.lock`), how it is started (`launch.json`, read by
  the shell and the tests) and the app's map of it (`app-map.json`).
- `crates/engine-host/`: starts the engine, passes its frames on, ends it with all it started.
- `crates/web-view/`: makes the web view that draws the window, so that Microsoft gets no report of its
  crashes, and removes what an earlier version kept of what was typed in it. The project's only unsafe
  code is there.
- `src-tauri/`: the shell. Its commands for the engine are in `src/engine.rs`, those for its
  language server in `src/language.rs`, those for the person's keys in `src/keys.rs`, OpenRouter's
  sign-in in `src/openrouter.rs`, the look for Ollama in `src/ollama.rs`, those for the files of an
  audit in `src/audit_files.rs`, those that know the marked folder of somebody else's paper and a place that
  OneDrive copies in `src/theirs.rs`, those that watch a project's folder in `src/watch.rs`, those for what
  the app remembers in `src/settings.rs`, those for the safety copy of text that is not saved in
  `src/unsaved.rs`, those for the versions a person did not take in `src/aside.rs`, those for a journal's
  letter and for answers and readings that are not finished in `src/letters.rs`, those that open what was
  built in `src/documents.rs`, the one that reads a picture of the paper in `src/pictures.rs`, the one for
  what is dropped on the window in `src/dropped.rs` and those that have the last words kept as it closes in
  `src/closing.rs`;
  `capabilities/` says who may call them, and which pages the window may open.
- `src/engine/`: the protocol's client, the capabilities document, the session the screens read, and the
  live checks (`live.ts`), which are the engine's language server.
- `src/assistant/`: "Ask the assistant", a page of the project that is open. The engine's requests for it,
  and what it tells meanwhile, are known to `src/engine/assistant.ts` alone, and those for a change it
  proposes to `src/engine/proposed.ts`. `proposals.ts` holds the changes that wait and the person's
  answers; only its `take` has one written, on their own yes.
- `src/audit/`: "Audit a paper", the person's own or one a journal sent them to review. `their-folder.ts` is
  the marked folder the latter is kept in, what is added to it, and its deletion on the person's own yes;
  `revision.ts` is for its revised version, set beside the one before it with the engine's `compare`.
- `src/ai-use/`: "How AI was used", a page of the project that is open: the records, what an author declares,
  and the statement. `declaring.ts` is what is asked of the engine, and only on the author's own yes.
- `src/build/`: "Build the paper", a page of the project that is open.
- `src/co-authors/`: "Co-authors", a page of the project that is open: the pages the engine makes for them,
  what they sent back, and where each stands. A file is shown first, and only `record` in `co-authors.ts`
  has one recorded, on the person's own yes to what was shown.
- `src/dropped/`: what is dropped on the window, and where it goes.
- `src/project/`: the project that is open, and those opened before. `turns.ts` lets what the person runs go before what the
  app runs by itself, so every desk is given the turns, never the session.
- `src/commands/`: All tools, and the screen of any command: its form, the question before it runs and
  its run. The form is drawn from the engine's description. The only commands named there are the
  three that wait for another program (`WAITING`).
- `src/respond/`: "Answer the reviewers", a page of the project that is open. `rounds.ts` has the rounds of
  review read again as the files change, `journal-letter.ts` the letter that is divided into their
  points, `drafts.ts` what is typed for a point and not saved in its round, and `sent.ts` what the engine
  is asked to write in one.
- `src/send/`: "Send it", a page of the project that is open: what there is to do before a journal has the
  paper, a line for each once it is built. `pack.ts` is the submission pack and where its line stands, and
  `covering.ts` the covering letter, which is written on the page for writing (`WriteLetter.tsx`).
  `figures.ts` is what a person sees in each figure (`FigureScreen.tsx`), which only its `give` has filed, on
  their yes, and `kept-figures.ts` keeps what is typed until then. `checklist.ts` is what the paper answers to
  a reporting guideline (`ChecklistScreen.tsx`): only its `fetch` gets a guideline and only its `give` has an
  answer written, each on their yes. No part of it sends, mails or deposits.
- `src/settings/`: Settings, with the AI providers and their keys. The list and the terms are the
  engine's.
- `src/panel/`: the review panel: what would be sent, the question, and the run on a yes; and what its
  readers wrote (`Wrote.tsx`), which `told.ts` reads and `wrote.ts` asks the engine for. `answers.ts` has
  what the authors answer to it, which only its `write` has written, on their own press, and
  `kept-answers.ts` keeps what is typed until then. `who.ts` is who reads a round (`WhoReads.tsx`), and
  `readings.ts` what a person finds as they read (`PersonReads.tsx`), which only its `file` has filed, on
  their yes to what its `look` said. `kept.ts` is how answers and readings are kept.
- `src/write/`: "Write", a page of the project that is open. `writing.ts` is all the text that is open or
  was not saved, `open-text.ts` one file of it, `found-in-text.ts` what was found in it, and only
  `editor.ts`, `marks.ts`, `values.ts`, `offering.ts` and `differences.ts` name CodeMirror.
- `src/`: the other screens. `locales/en/app.json`: every string they say.
- `tests/`: `unit`, `contract` (the pinned engine), `editor` (in Edge), `e2e` (the built app),
  `support`.

## Rules

- The app holds no rule of its own. Every check, decision and record is the engine's; the app shows
  it and puts the engine's questions to the person. Where the engine lacks something the app needs,
  it is added to the engine, not worked around here.
- The app pins one released engine. It refuses a capabilities document whose `version` it does not
  know, and its `parity` test fails when its map lacks a command, gate, feature or finding code.
- The app asks before it installs anything or sends anything off the machine.
- Inside the app, Claude is used with an API key only, never with a subscription's sign-in.
- Every string of the interface goes through the translation catalogue. English only for now. What the
  engine says is shown inside `EngineText`; what Windows says, or a line that is no message, inside
  `OutsideText`. The shell sends a code for what went wrong, never a sentence.
- What the content policy refuses fails the window's test. A library's own style is allowed by its
  hash in `tauri.conf.json`, never with `unsafe-inline`.
- Import React Aria by component (`react-aria-components/Button`), never the whole package.
- The repository is public: no personal path, no real manuscript, no key or certificate. Signing
  keys, store accounts and secrets are the owner's; write the steps, never do them.
- Tests come first, and each promise has a case that shows it can fail.
- npm and Cargo packages are pinned by their lockfiles, and GitHub Actions to a full commit SHA.
- Nothing goes to `main` without a pull request. It stays a draft until it is done and tested, and
  CI runs nothing on a draft.
