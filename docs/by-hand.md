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

## The rules of a journal

It needs no account. The worked example has an invented journal, whose rules nobody has confirmed.

1. Open the copy of the example, press **Send it**, then **See its rules**. Each rule has its words as they
   stand on the journal's page, with the lines around them.
2. Press **Confirm** beside a rule. Nothing is written: the page asks for your name first. Type it, and press
   the button again, which now says your name. The rule says who confirmed it and when.
3. Open `profiles/journals/demo-journal.yaml` in another program, change the number of the rule that you
   confirmed, and save the file. The page then has the new number, and says that the word of the person who
   confirmed it no longer counts.
4. Press **Change it** beside a rule, type another number, and press **Write the rule**. The engine refuses
   it, since the words of the page do not say that number, and what you typed is still there.
5. Go back to **Send it** and press **See its rules** again. The name is empty, for whoever comes next.
6. With a journal you know, save its page for authors as text. Under **All tools**, `journal` begins its rules
   from that page. Give two or three of them here, with words you copy from the page.
7. On the same page press **Choose a model**, and take one of Ollama's or one you have a key for. Give the
   type of article in the words of the page, and press **See what would be sent**. Nothing has gone: open the
   file it names, and look for a word of your paper. Then send it. Compare what it proposes with the page, one
   rule at a time, and look above all for a right sentence of another type of article.
8. Press **See what would be sent** once more: the page says that this model answered already, and sends nothing.
   Choose another model, send, and press **Stop** at once. The page says that the pages may have gone.

## A pack for a journal

It needs no account, but a person has to look at what a journal would receive. The worked example will do,
with its folder `review` this time: the engine makes no pack of a paper that nobody has read.

1. Open the copy of the example and press **Send it**. The page says that the app sends nothing, and that it
   does not know of a pack.
2. Press **Make the pack**. It ends with a list of files. Press **Show the folder**: the files are those of
   the list. Open the paper and the title page, and read them as an editor would.
3. Change a word of the paper, in the app or in another program. The page says that the pack is of an
   earlier version, and what has changed. Put the word back: the pack is of the paper again.
4. Turn on **Keep the citations linked to Zotero** and press **Make the pack**, with Zotero open, then
   closed. The page asks first. Closed, it says why there is no pack, and offers one with plain citations.
