# The package

The app is given to people as an MSIX, the package format of the Microsoft Store. What is in it and
why is in [the design](design-0.1.md), under "How the engine is bundled" and "Inside the package".

## Making it

It needs what working on the app needs, and `makeappx` from the Windows SDK.

```powershell
npm run package
```

1. It lays out the engine in `engine/runtime` (`npm run engine:bundle` does this alone). Python, pandoc
   and poppler are fetched from their own projects' releases, as `engine/programs.json` pins them, and
   the packages from PyPI, as `engine/uv.lock` does. Each is held to its SHA-256: with one byte changed
   it is refused, and not kept. An engine that is there already, to the byte, is not laid out again,
   unless a pin or a script that lays it out has changed.
2. It builds the app.
3. It writes `licences.txt`, of all that is in the package ([licences](licences.md)).
4. It makes `release/ManuscriptGuard-<version>-testers-x64.msix`, and says its size. It refuses a file
   that names the home folder of whoever makes the package.

The workflow "Package" does the same on GitHub, then installs the package and drives the installed app
through its window. It runs for a pull request that changes how the package is made, and for `main`
unless only the pages have changed. Where several changes of `main` wait, the newest is tried. It does
not offer the package for download: that waits until the source of pandoc and poppler is published
beside it, and until Stop ends R inside the package.

**A new release of Python, pandoc or poppler** is pinned by hand: its version, its address, the folder
its archive unpacks to, and the SHA-256 that its release page gives. No robot proposes it. For poppler,
`scripts/engine-layout.ts` also lists the libraries its programs load.

## Installing the testers' package

It is not signed. Windows 11 installs such a package only for an administrator who asks for it by
name, in a PowerShell opened with "Run as administrator":

```powershell
Add-AppxPackage -AllowUnsigned -Path "C:\where\it\is\ManuscriptGuard-0.1.0-alpha.0-testers-x64.msix"
```

No setting of Windows is changed for this, and no certificate is trusted. The app is then in the
Start menu, as "Manuscript Guard (testers)". It is removed as any other app is, from the Start menu,
and no administrator is needed for that.

The Store's package is another one: it has the name and the publisher the Store gives, and the Store
signs it ([the steps](store.md)). Neither takes the place of the other on a computer.
