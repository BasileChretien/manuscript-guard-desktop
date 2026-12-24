# Licences

The app is under the [MIT licence](../LICENSE), and so is its engine. The package also carries the work
of others. `licences.txt`, in the package, names each one with its version and its licence, and has the
text of every licence. `npm run package` writes it, and stops when something it packs has no licence
text, or when it finds a program or a library whose owner it does not know.

| What                                                                            | Licence                                                    |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| pandoc, and poppler's `pdftotext`, `pdfinfo` and `pdftoppm`                     | GPL, version 2 or later                                    |
| poppler's language data                                                         | Adobe's terms, and the GPL, version 2 or 3                 |
| Python and the libraries inside it                                              | the Python licence, and each library's own                 |
| Microsoft's runtime library for C and C++                                       | Microsoft's terms for what may be passed on with a program |
| the libraries poppler loads, the Python packages, and those the app is built of | each one's own; none is under the GPL alone                |

pandoc and poppler run as programs of their own. The app starts them, and is not linked with them.

## The source of pandoc and poppler

Whoever gives away a program under the GPL has to give its exact source too. For each release,
`npm run sources` gathers it in `release/source`, from the addresses and SHA-256 in
`engine/programs.json`, and all of it is published with the release:

- pandoc: its source at the version carried.
- poppler: its source, the four patches and the build recipe that conda-forge made it with, and the source
  of its language data. The programs come from
  [poppler-windows](https://github.com/oschwartz10612/poppler-windows), which repacks conda-forge's build.

pandoc's own release does not list the versions of the Haskell libraries inside `pandoc.exe`. Their source
is on [Hackage](https://hackage.haskell.org), within the bounds that pandoc's source gives.

**When a pin changes**, its sources change with it in `engine/programs.json`. For poppler, look up which
build of conda-forge the new release repacks, and pin that build's source and recipe. The texts in
`packaging/licences` are read again from each library's own project.
