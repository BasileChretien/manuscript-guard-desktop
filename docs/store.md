# Putting the app in the Microsoft Store

These steps are for the owner of the Store account, and only for them: they reserve a name, answer for
the app and submit it. Do them in order. Microsoft's pages were read on 2026-12-24, and Partner Center
may have changed since.

## Before you start

Do not reserve the name yet if one of these is missing: a name that is reserved and not used within
three months is lost.

- [x] The installed app ends R when you press Stop ([design](design-0.1.md), "Inside the package").
- [ ] The app does what release 0.1 promises, and testers have used it.
- [ ] The [privacy page](privacy.md) says what the app does now. Submitting it needs its web address.
- [ ] It is decided whether the Store's package is for Windows 11 alone or for Windows 10 too.

## 1. Reserve the name

1. Open <https://aka.ms/submitwindowsapp> and sign in with the account of the Store.
2. Choose **New product**, then **MSIX or PWA app**.
3. Type `Manuscript Guard`, choose **Check availability**, then **Reserve product name**.

If the name is taken, stop and choose another first: the app shows its name in many places.

## 2. Copy the names the Store gives

1. In the app's page, open **Product management**, then **Product identity**.
2. Copy three values into a new file, `packaging/store.json`:

```json
{
  "name": "the value of Package/Identity/Name",
  "publisher": "the value of Package/Identity/Publisher, which starts with CN=",
  "title": "Manuscript Guard",
  "publisherTitle": "the value of Package/Properties/PublisherDisplayName"
}
```

They are no secret: every package the Store hands out has them. Commit the file.

## 3. See that the source of pandoc and poppler is published

The package tells people where it is, and the GPL asks for it. [The licences page](licences.md) says how
it is published. Nothing else goes on GitHub for the Store. This says whether it is there:

```powershell
npm run sources
```

## 4. Make the package

```powershell
npm run package -- --store
```

It stops where that source is not published. It makes `release/ManuscriptGuard-<version>-store-x64.msix`. It is not signed, and need not be: the Store
signs it. Windows does not install it before that, so try the testers' package of the same commit.

## 5. Fill in the submission

In the app's page, start a submission. Its parts, in order:

| Part                     | What to give                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| Pricing and availability | Free. **For the alpha, choose "Private audience"**: see below                                           |
| Properties               | A category (Productivity, or Education). The address of the privacy page, which a desktop app must have |
| Age ratings              | The questionnaire. Answer it for the app as it is                                                       |
| Packages                 | The `.msix` file of step 4                                                                              |
| Store listings           | A description, and at least one screenshot, better four: PNG, 1366 × 768 or larger, 50 MB at most       |
| Submission options       | Why the app has the restricted capability `runFullTrust`: the text below                                |

**The audience.** A private audience is a list of people, and nobody else sees the app. It can be opened to
everyone later. **An app that has been public can never be made private again**, so start private, and make
the list before the submission:

1. In Partner Center, open **Engage**, then **Customer groups**, and choose **Create new group**.
2. Name it, keep **Known user group**, and type the testers' email addresses. Each has to be the address of
   a personal Microsoft account: one from work or a university does not do.
3. In the submission, under **Audience**, choose **Private audience** and that group. The page then shows the
   link to send to the testers, who open it signed in with that account.

People can be added to the group later, without a new submission. If the group cannot be chosen, leave the
submission as it is and ask: do not go on with **Public audience**.

**The text for `runFullTrust`:**

> Manuscript Guard is a desktop app (Win32). It checks the scientific papers a person keeps in their own
> folders. It needs full trust to start the checking engine that comes with it, which reads and writes the
> paper's folder and runs pandoc and poppler, also in the package, and, when the person asks, the
> statistical software already on their computer, such as R.

**Two policies to have ready**, in case the testers of the Store ask (Store Policies 7.20):

- _10.2.2, code that is fetched later._ The engine never updates itself: a new engine is a new version of
  the app. For a paper whose citations stay live in Word through Zotero, the engine fetches one script
  that pandoc runs, Better BibTeX's filter. It is held to a SHA-256 that is in the package.
- _10.2.3, offering other software._ The app can install programs a paper needs, such as R, each named to
  the person, who agrees to the plan before anything is installed. The app does its own work without them.

## 6. Submit

Before you submit, open **Pricing and availability** once more, and read that the audience is **Private
audience** with your group. After the app has been public, this cannot be undone.

Choose **Submit for certification**. It takes up to three business days, and explaining `runFullTrust` can
make it longer. The app is usually in the Store within 15 minutes of passing. If it fails, the report says
which policy, and nothing is lost: the submission is corrected and sent again.
