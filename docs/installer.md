# The package

The app is given to people as an MSIX, the package format of the Microsoft Store. What is in it and
why is in [the design](design-0.1.md), under "How the engine is bundled" and "Inside the package".

## Making it

It needs what working on the app needs, and `makeappx` from the Windows SDK.

1. `npm run engine:bundle -- --python <folder> --pandoc <folder> --poppler <folder>` lays out the
   engine in `engine/runtime`. The folders are those the releases of python-build-standalone, pandoc
   and poppler unpack to. The packages come from PyPI, each held to its hash in `engine/uv.lock`.
2. `npm run package` builds the app, makes `release/ManuscriptGuard-<version>-testers-x64.msix`, and
   says its size. It refuses an engine that was not laid out to its end, or not from the present
   `engine/uv.lock`, and a file that names the home folder of whoever makes the package. Python,
   pandoc and poppler are not yet held to a pinned version.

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
signs it. Neither takes the place of the other on a computer.
