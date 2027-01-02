# Manuscript Guard Desktop

**In development. There is an early version for anyone to try, on Windows 11.**
[Download it here](https://github.com/BasileChretien/manuscript-guard-desktop/releases/tag/testers-2027-01-01):
the page says how to install it, and what to try first.

The desktop app of [manuscript-guard](https://github.com/BasileChretien/manuscript-guard), free and
open-source software for writing scientific papers in which every number can be traced to the
result it came from. The app is for researchers who do not use a terminal.

Its first release, 0.1, will run on Windows. It will audit a paper written in Word, PDF or LaTeX,
check a manuscript-guard project, show what the checks found, and build the paper.

The checks are the engine's: code that asks no AI model anything. The app shows what the engine
decided and has no rule of its own, so a paper is judged the same way in the app, at a terminal
and in continuous integration.

Until the app is ready:

- [check a paper in your browser](https://basilechretien.github.io/manuscript-guard/audit/), with
  nothing to install;
- [use the engine](https://github.com/BasileChretien/manuscript-guard#readme) from a terminal, from
  VS Code or with an AI agent.

## Working on the app

The app is made with [Tauri](https://tauri.app). It needs Windows, [Node](https://nodejs.org) 24,
[uv](https://docs.astral.sh/uv/) and [Rust](https://rustup.rs). `npm ci`, then `npm run engine` to
install the release of manuscript-guard it is made for, then `npm run app`. The other commands are in
[CLAUDE.md](CLAUDE.md).

## Licence

[MIT](LICENSE). The package also carries the work of others, under [their own licences](docs/licences.md).

See also: [privacy](docs/privacy.md), [who signs the app](docs/code-signing.md).
