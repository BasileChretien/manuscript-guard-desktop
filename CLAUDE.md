# manuscript-guard-desktop

The desktop app of [manuscript-guard](https://github.com/BasileChretien/manuscript-guard) (the
engine): Tauri 2 with a TypeScript web interface, and the Python engine as a process the shell
starts (`python -m manuscript_guard serve`, JSON-RPC 2.0 in Content-Length frames over stdio, no
network port). Release 0.1 is "Audit and check", for Windows. The app is for scientists who do not
program, anywhere: assume nothing about their institution, journal, country or habits.

## Commands

None yet. The pull request that adds the scaffold writes them here.

## Layout

- `docs/`: the design of each release, with the decisions and their dates. `design-0.1.md` first.

## Rules

- The app holds no rule of its own. Every check, decision and record is the engine's; the app shows
  it and puts the engine's questions to the person. Where the engine lacks something the app needs,
  it is added to the engine, not worked around here.
- The app pins one released engine. It refuses a capabilities document whose `version` it does not
  know, and its `parity` test fails when its map lacks a command, gate, feature or finding code.
- The app asks before it installs anything or sends anything off the machine.
- Inside the app, Claude is used with an API key only, never with a subscription's sign-in.
- Every string of the interface goes through the translation catalogue. English only for now.
- The repository is public: no personal path, no real manuscript, no key or certificate. Signing
  keys, store accounts and secrets are the owner's; write the steps, never do them.
- Tests come first, and each promise has a case that shows it can fail.
- npm and Cargo packages are pinned by their lockfiles, and GitHub Actions to a full commit SHA.
- Nothing goes to `main` without a pull request. It stays a draft until it is done and tested, and
  CI runs nothing on a draft.
