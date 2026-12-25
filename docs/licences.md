# Licences

The app is under the [MIT licence](../LICENSE), and so is its engine. The package also carries the work
of others. `licences.txt`, in the package, lists them with their licences and the texts, and with their
versions where they are known. `npm run package` writes it, and stops when:

- something listed has no licence, or no text of it;
- a program, a library or a compiled Python module has no known owner;
- `pandoc.exe` names a Haskell library that is not listed, or no longer names one that is;
- Python, pandoc or poppler is another build, or a compiled Python package another version, than the one
  whose inside was looked up.

**What it cannot see:** a library built into a program that does not name it. `pandoc.exe` names 201
Haskell libraries, and a few small ones may leave no name in it. One such is listed, `ansi-terminal`: two
of those named need it, at the version of its twin, `ansi-terminal-types`. Nor can it see the end of a
name or a version that is cut.

| What                                                                            | Licence                                                    |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| pandoc                                                                          | GPL, version 2 or later                                    |
| the Haskell libraries inside pandoc                                             | each one's own; two are under the GPL, version 2 or later  |
| poppler's `pdftotext`, `pdfinfo` and `pdftoppm`                                 | GPL, version 2 or 3                                        |
| poppler's language data                                                         | Adobe's terms, and the GPL, version 2 or 3                 |
| Python and the libraries inside it                                              | the Python licence, and each library's own                 |
| Microsoft's runtime library for C and C++                                       | Microsoft's terms for what may be passed on with a program |
| the libraries poppler loads, the Python packages, and those the app is built of | each one's own; none is under the GPL alone                |

pandoc and poppler run as programs of their own. The app starts them, and is not linked with them.

## The source of pandoc and poppler

Whoever gives away a program under the GPL has to give its exact source too. It is published on a page
of its own: a release of this repository named for the versions carried, such as
`source-pandoc-3.9.0.2-poppler-26.09.0`, which holds nothing else. `licences.txt` gives its address. So
it is published once, for every package that carries those versions, and **it is never taken down while
one of these packages is in use**. On it are:

- pandoc: its own source at the version carried. The source of each Haskell library inside it is on
  [Hackage](https://hackage.haskell.org), and that of GHC's own libraries and of GMP is in the source of
  GHC, the compiler: `licences.txt` gives each address, with the exact version. Version 3 of the GPL
  allows a source that others keep, as long as it stays there.
- poppler: its source, the four patches and the build recipe that conda-forge made it with, and the source
  of its language data. The programs come from
  [poppler-windows](https://github.com/oschwartz10612/poppler-windows), which repacks conda-forge's build.

**To publish it**, which is the owner's to decide, since anyone can see it from then on:

1. `npm run sources` gathers the files in `release/source`, about 15 MB, from the addresses in
   `engine/programs.json`, each held to its SHA-256. It writes in `release/source.md` what the page is to
   say, and says which files are not published yet.
2. This makes the page as a draft, which only the owner sees:

   ```powershell
   gh release create source-pandoc-3.9.0.2-poppler-26.09.0 --draft --latest=false --title "Source of pandoc 3.9.0.2 and poppler 26.09.0" --notes-file release/source.md (Get-ChildItem release/source).FullName
   ```

3. This opens it to everyone, and makes the tag of that name on `main`:

   ```powershell
   gh release edit source-pandoc-3.9.0.2-poppler-26.09.0 --draft=false --latest=false
   ```

4. `npm run sources` again: it has to end with "All published, to the byte".

`npm run package -- --store` makes no package before that. The testers' package is made without it, for
the workflow that tries it, and is given to nobody before that.

**When a pin changes**, its sources change with it in `engine/programs.json`. For poppler, look up which
build of conda-forge the new release repacks, and pin that build's source and recipe. Then look up again
what is inside the new release, each text at its own project, and correct `packaging/licences`:

- `carried.json`: the libraries inside the programs and the compiled Python packages. `readFor` has what
  they were read for: the SHA-256 of each program's pin, and the version of each package.
- `pandoc.json`: the Haskell libraries, from their pages on Hackage. `npm run package` names those that are
  missing and those to take out. A name of more than 14 letters or a version of more than 8 is cut in
  `pandoc.exe`, and ends with `_`.
