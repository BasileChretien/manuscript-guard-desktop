# What a person tries by hand

The tests use invented keys and a stand-in for each provider, on the computer they run on. These steps
need a real account, so the person whose account it is does them, before a release that changes keys,
the sign-in, the review panel or the assistant. Use a paper you may show to the provider, and not one that is
confidential. Never put a key in an issue, a chat or a file.

The worked example of manuscript-guard will do. Copy its folder `example`, and delete the folder `review`
in the copy: it holds the example's own rounds, and the panel would go on from the last of them.

The panel's calls are charged to your account with the provider. The copy with one model is four calls
of about 30 kB each, and the page says so before anything is sent.

## A key you type

1. Open **Settings**. Find the provider and press **Add a key**. Paste the key and press **Keep this
   key**. It says "Windows keeps your key."
2. Close the app and open it again. Settings still says it.
3. In Windows, open **Credential Manager**, then **Windows Credentials**. There is one entry whose name
   begins with `manuscript-guard` and ends with the provider's address.

## OpenRouter's sign-in

1. In **Settings**, under OpenRouter, press **Sign in with OpenRouter**. Your browser opens
   OpenRouter's own page. Look at the address: it begins with `https://openrouter.ai/`.
2. Say yes there. The browser then says that OpenRouter has answered, and the app that Windows keeps
   your key. On OpenRouter's site, under your keys, there is a new one named `manuscript-guard`.
3. Press **Remove the key**, then sign in again and say no. The browser says that this page brought the
   app no key. Press **Stop waiting** in the app: it says that it has no key.

If the browser says it cannot open the page after your yes, or the app goes on waiting, write down what
the address bar shows up to the first `?` and nothing after it: what follows is a secret.

## A panel

1. Open **Review panel**, choose the paper's folder and press **Show the list**. Take off the models
   that are there. Under **Add a model**, choose the provider, type a model as the provider's own pages
   name it, for instance `mistral-large-latest`, and press **Add this model**.
2. Press **See what would be sent**. Read the page: the files, what is never sent, the provider, its
   model and its terms. Open the file it names, which has every request as it would go.
3. Press **Send it to be read**, then **Not now**. On the provider's site, your use has not changed.
4. Press **Send it to be read**, then **Send it**. It ends with where each reading is kept. On the
   provider's site there are as many calls as the page said.
5. Press **See what would be sent** again, change a word of the paper in another program, then send it.
   It says that nothing was sent, since the paper has changed.
6. Look at **What they wrote**, further down: the readings that came back are there, though nobody asked
   for them. Take the words that one point is about out of the paper in another program, and press **Read
   it again**. That point says that its words are no longer in the paper, and it still has no answer.
7. Press **Answer this point** under one of them, choose **I changed the text**, write what was done and
   press **Save the answer**. The point has your answer. Open the file of that reader in another program:
   it has the answer, and what the reader wrote is as it was. The checks do not say that the reading was
   changed.
8. Answer another with **I leave it as it is**. The list has the authors of `authors.yaml`, and none is
   chosen for you. Press **Take the answer back**: its words are in the form again.
9. Type an answer to a third, and do not save it. Add an answer to the same point in that reader's file,
   in another program, then press **Save the answer**. The page says that nothing was saved, and has both
   the answer in the file and what you typed.
10. Close the app with those words in the form, open it again, and press **Show what they wrote**. The page
    says that what you typed is here again, and the form has it. Where you had chosen who decides, you are
    asked again.

## A person who reads

Nothing of this is sent, and no account is needed. Use the copy of the example.

1. Open **Review panel**, choose the paper's folder and press **Show who reads**. The four reviewers are
   the engine's own. Press **Add a reviewer**, call them what you like in your own language, say what they
   look at, and press **Add this reviewer**. The file `review/panel-1.yaml` has all five.
2. Under your reviewer, press **Name who reads** and give your own name. It says that you have not read yet.
3. Press **Read the paper as this reviewer**. The text has the numbers of the analysis, not their names, and
   cannot be changed. Select a sentence with a number in it, press **Add a point about the selected words**,
   say how serious it is and what you found. Do it once with the mouse and once with the keys alone.
4. Close the app, open it again and press **Show who reads**. Your reviewer has a reading that is begun.
   Press **Go on with this reading**: all of it is there.
5. Say how the paper stands. Change a word of the paper in another program, then press **I have finished**.
   It says that the paper has changed, and shows it as it is now once you ask. Say that you have read it.
6. Press **I have finished** again. It says whether the words of each point were found
   in the paper, and that nothing can be put right after. Press **Go on reading**, then finish again and press
   **File it and seal it**. What you wrote is under **What they wrote**, and the checks do not say that the
   reading was changed.

## The assistant

It is on the page of a project that is open, with an engine that has one. Each message is charged to your
account with the provider.

1. Open the copy of the example and press **Ask the assistant**. Choose a model. Read the page: the
   provider and its terms, what can be sent, what is never sent. Press **Choose another model**. On the
   provider's site, your use has not changed.
2. Choose the model again and press **Yes, start the conversation**. Ask "What does the paper
   conclude?". The words come as the model writes them. Each thing it read has a line: open one, and
   it has the text that was sent. The tokens agree with what the provider's site says.
3. Ask for something long, such as a comment on every paragraph, and press **Stop** while it writes. It
   stops within a second or two. Press **Try again**: it answers from the start of that answer.
4. Ask it to write its answer with a picture from a website and a table in Markdown. The page shows the
   characters it wrote, and no picture.
5. Start a message, press **Back to the project**, then **Ask the assistant**. The conversation and the
   words you typed are there. Leave the project and open it again: they are gone.
6. In **All tools**, run `respond` in the copy with its option for opening a round, then come back to the
   conversation. The page has a button for the letter of round 1. Before you press it, ask the model to
   check the paper: the line of that tool says how many findings were left out, and none of the
   reviewers' words is in it. After your yes to the letter, ask again: they are.
7. In **Write**, change a sentence and do not save it. Go to the conversation: the button reads
   "Save and send". Press it and ask what that sentence says. The answer has the changed one.
8. Ask it to shorten a sentence that has a result in it. Once it has ended, the change waits under the
   conversation: what goes is struck through, what comes is underlined. **See it in the text** opens
   the file at that sentence, which is as it was.
9. Take off the tick of one difference where there are several, and press **Accept**. The file on the
   disk has the rest. In **Write**, **Ctrl+Z** gives the old words back, as unsaved text. **How AI was
   used** has the change.
10. Ask for another change, press **Change the words**, take the result's code out and press **Accept**.
    The page says why it is not taken, and the file is as it was. Press **Leave it out**.

## The start of a report

On a computer with Word. The tests never start it: they save the report under a name that is no Word file's.

1. Open **Audit a paper**, choose **Somebody else's** and keep a paper that you may use for this. Press
   **Audit the paper**, then **Start my report**, and save it in the folder that the window shows. Word opens
   it, with its headings and its list, and no message about the file.
2. Write a sentence in it, save it and close Word. In the properties that Windows shows for the file, nobody is
   named as its author or as who saved it last.
3. Open it again in Word, then press **Start my report** in the app and save it under the same name. The page
   says that Windows could not save it, and your sentence is still in the file.
4. With it open in Word, press **My review is sent** and delete the paper. The page names the report as a file
   that is open, and keeps it. Close Word and delete the paper again.
5. On a computer where no program opens Word files, press **Start my report**. The page says that it is saved
   and was not opened, or Windows asks which program is to open it.

## OneDrive

On a computer where OneDrive is set up, with an account of your own or of your employer. The app learns from
Windows which folders it copies, and the tests can only make that up.

1. Open **Audit a paper** and choose **Somebody else's**. Name any file that is no real paper, and choose a
   place inside the OneDrive folder. Press **Keep the paper there**: the app asks before it copies anything.
   Answer **Choose another place**: OneDrive has no new folder.
2. If OneDrive backs up your Documents or your Desktop, choose a place there. The app asks as well.
3. Choose a place outside OneDrive. It does not ask.
4. With a second OneDrive account, or a library of SharePoint that is synchronised, try its folder too.

## Ollama

With Ollama running, **Settings** has its version and its models. A model that runs on Ollama's own
servers is marked.

1. Quit Ollama. Open **Review panel**, choose a paper's folder, press **Show the list**, take off the
   models that are there and add one of Ollama's by its name. The list says that the app does not know
   whether it runs on this computer, and why.
2. Press **See what would be sent**. The page says that nothing can be sent, and **Send it to be read**
   does nothing.
3. Start Ollama and press **See again what would be sent**. The page says that the text stays on this
   computer, and so does the list.
4. If your Ollama has a model of its servers, copy it under another name, for instance
   `ollama cp gpt-oss:120b-cloud mine`. Press **Read the list again**, so that the form offers the
   copy, and add it. The list says that it does not run on this computer. Do not send your paper to it
   unless you mean to. `ollama rm mine` removes the copy.

## A model that reads somebody else's paper

With Ollama running, a model of yours that writes text, and a paper you invent or may show to anybody.

1. Open **Audit a paper**, choose **Somebody else's**, and have the paper kept in a folder of its own. Below
   the checks is **A model on this computer**. Quit Ollama and press **See which models can read it**: the
   page says that Ollama did not answer.
2. Start Ollama and press **Look for the models again**. None is chosen for you. A model of Ollama's own
   servers, or a copy of one, is in the list of those that cannot be used, with why.
3. Choose one and press **See what it would read**. The question names the files and asks whether the journal
   allows it. Press Enter at once: that is a no, and nothing was read.
4. Ask again and say yes. The page says since when the model reads. Open a project of your own: it is
   checked, and the model reads on. Come back and drop another paper on the window: the page names it, and
   does not take it. Press **Stop the model**: the page says that nothing was kept, and that the other paper
   can be opened now. The Task Manager shows Ollama at rest. Press **My review is sent**: the question says
   what Ollama can keep, though no reading is there. Answer no.
5. Say yes again and let it end. What it said is under its name, by section. Look for two of the words it
   quotes: they are in the paper. What is not for use is closed, at the end.
6. Press **Start my report from what a model said**. Windows asks where, and begins in the paper's folder.
   Word opens the file: each paragraph of the model's begins with `[Model]`, and two headings have nothing
   under them. Press it again and choose the same name: the file is not written over, whatever Windows asked.
7. Press **My review is sent**. The question names `readings\1.json` and what Ollama can keep. Say yes.
