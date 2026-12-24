# Code signing

Who vouches for the program you install, and how to check it.

| Build                          | Signed by                                   | For whom               |
| ------------------------------ | ------------------------------------------- | ---------------------- |
| The one in the Microsoft Store | Microsoft, once it has passed certification | everyone               |
| The testers' package           | nobody                                      | people asked to try it |

- **From the Store**, Windows checks the signature by itself, before it installs the app and each time a
  file of it is read.
- **The testers' package is not signed.** Windows 11 installs it only for an administrator who asks for an
  unsigned package by name ([how](installer.md)). Take it only from the project's own releases, and never
  trust a certificate or change a security setting of Windows for it: neither is needed.
- **Outside the Store**, a signed installer is meant to come later, with a certificate that
  [SignPath Foundation](https://signpath.org) gives to open-source projects. It has not been asked for yet.

## What the package is made from

Every release is made from the source in this repository, by one command (`npm run package`).

- Python, pandoc and poppler are fetched from their own projects and held to the SHA-256 in
  `engine/programs.json`; the Python packages to those in `engine/uv.lock`; the app's own packages to
  `Cargo.lock` and `package-lock.json`. One changed byte is refused.
- A change is made in a pull request, and is tested before it is merged.
- The signing accounts are the maintainer's alone. No key or certificate is in this repository.

To check a testers' package you were given, compare its SHA-256 with the one on its release's page:

```powershell
Get-FileHash "C:\where\it\is\ManuscriptGuard-0.1.0-alpha.0-testers-x64.msix"
```

Something looks wrong? Say so [on GitHub](https://github.com/BasileChretien/manuscript-guard-desktop/issues).
