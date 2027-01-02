# Privacy

This is about Manuscript Guard, the app for Windows, version 0.1.

**The app sends its makers nothing.** It counts no use, sends no crash report, does not look for a new
version, and has no account to sign in to. Your papers stay in their own folders, on your computer.

## What can leave your computer

Some tools ask a service for something, such as whether a reference exists. The app asks you first, and
nothing goes before your yes. It asks each time, and for the assistant once for each conversation.

- **References and searches.** Tools that look works up send the DOI, the other identifier or the words
  to search for to public registries such as Crossref, PubMed, OpenAlex and DataCite. Your email address
  goes with a request only if you have set one for this (`lookup.contact` in the paper's `paper.yaml`, or
  `MANUSCRIPT_GUARD_CONTACT`): some registries ask for one.
- **A review by an AI model.** The text the review needs goes to the providers that the paper's settings
  name. Before it asks, the Review panel page shows what would be sent, to whom, and what each provider
  says it does with a text. Of a provider that the paper adds, it can only say that it does not know. The
  same review run from All tools asks first too, but shows none of this: use Review panel for an
  unpublished paper, above all if somebody else wrote its settings. A model that runs on your own
  computer, with Ollama, sends nothing out. Ollama also has models that run on its own servers: the app
  marks them, and your text goes there. Where Ollama does not say which of the two a model is, for
  instance because it is not running, the app says so and sends nothing.
- **The assistant.** You ask an AI model about the paper that is open, and it reads the paper through
  tools. Before the first message, the page shows the provider and the model, what the provider says it
  does with a text, and what can go: your messages, the paper, its results, its references, the passages
  you kept from the works it cites, and the analysis code unless you leave it out. After your yes, what
  goes depends on what you ask and on what the model then asks to read. Each message sends the whole
  conversation again, with all that was read in it. The page lists each thing the model was given, and
  shows all of it when you open its line. The files of your data are not sent, but a value of yours that
  stands in the text, the results or the code goes with it. A journal's letter and its reviewers'
  comments go only after a yes of their own, for each round. A model that runs on your own computer, with
  Ollama, sends nothing out.
- **OpenRouter's sign-in.** When you press its button in Settings, OpenRouter's page opens in your
  browser. If you say yes there, the app asks OpenRouter for a key. Nothing of a paper goes with it.
- **Deposits and sources.** Tools that deposit files, or fetch a source, a checklist or a pandoc filter,
  reach the service each one names. So does the page of the reporting checklist, which fetches a guideline
  from its publisher, or from an open archive that has it: nothing of the paper goes with it.
- **Programs you agree to install** are fetched from where the plan you agreed to says.

A service you reach sees your internet address, as any website does, and has its own privacy policy.

A paper can have scripts of its own, such as its analysis in R or Python. They run as you, and can do
what any program of yours can. Run those of a paper only if you trust it.

## What Windows itself sends

The app's window is drawn by Microsoft Edge WebView2, a part of Windows. It sends Microsoft some
diagnostic data about how it runs, which no app can turn off. It can send more where the diagnostic data
setting of Windows allows it. These are Microsoft's, not the app's:
[Microsoft's page](https://learn.microsoft.com/microsoft-edge/webview2/concepts/data-privacy) says what
they are, and its [privacy statement](https://aka.ms/privacy) covers them. The app does not use
SmartScreen in its window.

When WebView2 crashes, it writes a report with a part of what was in memory. By default it sends the
report to Microsoft where the settings of Windows allow it. The app turns that off, and the report stays
on your computer. **The testers' version of 31 December 2026 does not turn it off yet.** In the reports
that were looked into, your name in Windows was there, in the names of folders, and the words typed in the
app were not. Nobody can promise that they never are. If another part of the app stops with a fault,
Windows may report it as it does for any program, by its own settings.

If you installed the app from the Microsoft Store, Microsoft knows that you did. It gives an app's makers
reports, such as how many people installed it and how it crashed.

## What is kept on your computer

| What                                                           | Where                          | When the app is removed |
| -------------------------------------------------------------- | ------------------------------ | ----------------------- |
| Your papers, and the records the checks keep beside them       | the paper's own folder         | they stay               |
| A paper a journal sent you, and what you keep with it          | the folder you said            | it stays                |
| The app's settings, the engine's cache and its crash reports   | the app's private folder       | Windows removes them    |
| Reports of a crash of the part that draws the window           | the app's private folder       | Windows removes them    |
| Text you typed and did not save, and versions you did not take | the app's private folder       | Windows removes them    |
| A journal's letter while you divide it into points             | the app's private folder       | Windows removes it      |
| What you typed for a reviewer's point, or to add one, unsaved  | the app's private folder       | Windows removes it      |
| What you typed for a point of the review panel, unsaved        | the app's private folder       | Windows removes it      |
| A reading for the review panel that you have not finished      | the app's private folder       | Windows removes it      |
| What you saw in a figure, and have not filed                   | the app's private folder       | Windows removes it      |
| The keys you gave for AI providers                             | the Windows Credential Manager | **they stay**           |
| What a script of a paper wrote, or a program you installed     | where it put it                | it stays                |

What you and the assistant say is kept in memory, and in no file of the app's. It is gone once you close
the project or the app.

The app's settings hold the folders of the last ten projects you opened, and nothing else about them. The
folders of the last ten papers you were sent to review are in a list of their own. You can take each off
either list in the app. That deletes nothing in the folder.

A browser keeps what is typed in the fields of a page, to offer it again. The part of Windows that draws the
window does so too, and the app turns that off. **The testers' version of 31 December 2026 does not turn it
off yet**: a word typed there, or the path of a paper, can be in the app's private folder. A later version
removes it as it starts.

Text you type and have not saved is copied to the app's private folder within ten seconds, and as you
close the window, so that a crash does not lose it. The copy goes when you save the text or drop it. Where
a file changed while you typed, you choose between two versions, and the one you do not take is kept there
for 30 days. Write lists those of the paper that is open and deletes one when you say so. After you rename
or move the paper's folder, it lists those made before only once the folder is back under its old name and
place. Until then a copy of text you had not saved stays in the app's folder, for as long as the app is
installed. A copy has the words themselves, the folder of the paper and the name of the file, and any
program that runs as you can read it.

A letter from a journal that you divide into the reviewers' points is kept in the app's private folder too,
with the changes you make, from the moment it is divided. It goes when its points are in the round of
review, or when you throw it away on the page. Another program, such as a backup, can have its file open at
that moment, and then Windows does not let it be removed. The page says so, and the app tries again every ten
seconds until it is gone, also when you divide another letter meanwhile. If you close the app before that, it
tries again only when you are back on that page of that paper, where the letter may be shown once more: then
throw it away again. Where you had divided another letter before you closed the app, the page shows that one,
and tells you while an earlier copy is still there. If you do neither, or rename or move the paper's folder, it
stays there for as long as the app is installed. So does one that the app cannot read any more, until you throw
it away or divide another letter for that paper. Reviewers write in confidence, and any program that runs as
you can read it.

What you type for a reviewer's point, or to add one, is copied there as you type, with the comment it is
for, the words it is to replace and the name of the point. The copy goes when you save the point or drop
what you typed. Where another program has its file open at that moment, the page says so, and the app tries
again every ten seconds until it is gone, also when you type for another point meanwhile. If you close the app
before that, it tries again only when you are back on that page of that paper, where what you dropped may be
shown once more: then drop it again. If you neither save nor drop what you typed, or rename or move the
paper's folder, it stays there for as long as the app is installed. So does what the app cannot read any more,
until you drop it or type an answer for that paper. What you save is in the file of the round, in the paper's
own folder.

What you type for a point of the review panel is copied there too, with the name of the reader's file, the
name of the point in it, and the answer the point had when you began, which can name the author who decided
it. Whom you choose as the one who decides is not in the copy. It goes when you save the answer or throw it
away. An answer that you take back is copied there too, before it leaves the reader's file, and its words are
in the form for the next one: save that or throw it away, and the copy goes. Where another program has its
file open at that moment, the page says so, and the app tries again every ten seconds until it is gone, also
when you type for another point meanwhile. If you close the app before that, it tries again only when the
page shows once more what the panel of that paper wrote, where what you threw away may be shown again: then
throw it away once more. If you neither save nor throw away what you typed, or rename or move the paper's
folder, it stays there for as long as the app is installed. So does what the app cannot read any more, until
you throw it away, type an answer for that paper or take one back. What you save is in the reader's file, in
the paper's own folder.

A paper that you read yourself for its review panel is read from its own folder, and nothing of it is sent.
What you write as you read is copied to the app's private folder as you type: your name, the reviewer you
read as, each point, the words of the paper it is about, your verdict, and what you say of the paper as a
whole. The copy goes when the reading is filed or you throw it away. Where another program has its file open
at that moment, the page says so, and the app tries again every ten seconds until it is gone, also when you
go on with another reading meanwhile. If you close the app before that, it tries again only when the page
shows once more who reads that paper, where what you threw away may be shown again: then throw it away once
more. If you neither file nor throw away what you wrote, or rename or move the paper's folder, it stays there
for as long as the app is installed, and any program that runs as you can read it. So does what the app
cannot read any more, until you throw it away or write something as a reviewer of that paper. A reading that
is filed is in the paper's own folder, with your name, and stays there.

A figure that you look at is read from the paper's own folder and drawn in the window, and nothing of it is
sent. What you write about it is copied to the app's private folder as you type: your name, your answer to
each question, what you raise and your verdict, with the figure's caption and its text for blind readers as
they were. The copy goes when what you saw is filed or you throw it away. Where another program has its file
open at that moment, the page says so, and the app tries again every ten seconds until it is gone. If you
close the app before that, it tries again only when you are back on the page "Send it" of that paper, where
what you threw away may be shown again: then throw it away once more. If you neither file nor throw away what
you wrote, or rename or move the paper's folder, it stays there for as long as the app is installed, and any
program that runs as you can read it. So does what the app cannot read any more, until you throw it away or
write about a figure of that paper. What is filed is in the paper's own folder, beside the figure, with your
name, and stays there.

### A paper a journal sent you

You have such a paper in confidence, so the app does more for it than for your own.

- **It is copied to a folder of its own**, in the place you say, and the folder is marked as somebody else's
  paper. This app gives nothing of a marked folder to an AI provider, to the assistant or to an agent,
  whatever a setting says. The file you chose at first stays where it was, with no mark: the page names it,
  so that you can delete it there yourself.
- **What the app writes about it goes into that folder too**: its report, the copy with comments, the
  citations and the start of your own report. They are nowhere else unless you save one elsewhere. Those you
  do not save go when the next one is read, and when the app closes. One that you wrote in stays, and
  so does a file you put beside it. Where the app closes before an audit has ended, its files stay too. What
  stays there goes when you delete the paper.
- **Nothing of it is sent, but for a lookup you say yes to.** First the page lists what a lookup would send,
  and it sends that only after another yes. A request can point to the paper, a trial's number most of all.
- **Where OneDrive copies the place you chose to the internet**, the app asks before it puts the paper there.
  It can tell this of OneDrive alone, and of no other program that copies files.
- **Once your review is sent, the app deletes the paper when you say so.** It first names every file that
  would go, those you put there too. They are deleted for good, and do not go to the bin. The folder leaves
  the app's list as well. This does not reach a copy you saved or made elsewhere, one that a cloud drive has
  on the internet, a backup, or a git repository that the folder is in. A file that is open in another
  program stays until you close it there and delete the paper again. The page names it.

The name of the folder is not protected: it stands in the list of the app and in every path. Choose one that
says nothing of the paper. Only this app and manuscript-guard go by the mark. Any other program that runs as
you can read the folder.

### Keys

To remove a key, open Settings in the app. After the app is removed, open "Credential Manager" in
Windows, then "Windows Credentials". Another program that runs as you can ask Windows for such a key, as
for any other kept there.

## Questions

Ask [on GitHub](https://github.com/BasileChretien/manuscript-guard-desktop/issues). What you write there
is public, so put nothing of an unpublished paper in it.
