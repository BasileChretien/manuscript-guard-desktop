// What a co-author sent back. A file is shown first, with whose it is and what it says, and is recorded on
// the person's yes. A Word file goes to the engine's own tool for it.

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { IMPORT } from "../build/After.tsx";
import { PathInput } from "../commands/FieldInput.tsx";
import { folderOf, pathFrom } from "../commands/paths.ts";
import type { Command } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { EngineText, PersonText } from "../quoted.tsx";
import type { Choose } from "../shell/choose.ts";
import type { Came, CoAuthorsOf, State } from "./co-authors.ts";
import { FromWord, type InText } from "./FromWord.tsx";
import { OneFile } from "./OneFile.tsx";
import { Lines } from "./shared.tsx";
import { hasNew, type Look } from "./told.ts";

interface Given extends InText {
  people: CoAuthorsOf;
  state: State;
  choose: Choose;
  importing: Command | null;
  open: (command: Command, filled: Record<string, string>) => void;
}

export function CameBack({ people, state, choose, importing, open, ...inText }: Given) {
  const { t } = useTranslation();
  const { came, inWord, word, waiting, doing } = state;
  const here = useRef<HTMLElement>(null);
  const files = came?.files;
  const wordFile = inWord?.file ?? word;
  // What is dropped on the window comes here from wherever the person is on the page.
  useEffect(() => {
    if (files || wordFile || waiting) here.current?.scrollIntoView({ block: "nearest" });
  }, [files, wordFile, waiting]);
  const toTool = (document: string) =>
    importing && (
      <Button
        className="main-button"
        onPress={() => open(importing, { [IMPORT.document]: document })}
      >
        {t("findings.tool", { command: importing.name })}
      </Button>
    );
  return (
    <section ref={here} aria-labelledby="came-back">
      <h2 id="came-back">{t("co_authors.back_from.title")}</h2>
      <p>{t("co_authors.back_from.says")}</p>
      <Ask people={people} choose={choose} />
      {waiting && <Waiting files={waiting} people={people} isAtWork={isAtWork(doing)} />}
      {word !== null && (
        <div className="note">
          <p>
            <PersonText>{word}</PersonText>
          </p>
          <p>{t("co_authors.back_from.word")}</p>
          {toTool(word)}
        </div>
      )}
      {inWord && (
        <FromWord
          came={inWord}
          people={people}
          isAtWork={isAtWork(doing)}
          tool={toTool(inWord.file)}
          {...inText}
        />
      )}
      {came && <Shown came={came} people={people} isAtWork={isAtWork(doing)} />}
    </section>
  );
}

const isAtWork = (doing: State["doing"]) => doing !== null && doing !== "reading";

/** What came while the app was writing another. */
function Waiting(given: { files: readonly string[]; people: CoAuthorsOf; isAtWork: boolean }) {
  const { files, people, isAtWork } = given;
  const { t } = useTranslation();
  return (
    <div className="note">
      <p>{t("co_authors.back_from.waiting")}</p>
      {files.map((file) => (
        <p key={file}>
          <PersonText>{file}</PersonText>
        </p>
      ))}
      <Button
        className="main-button"
        aria-disabled={isAtWork}
        onPress={() => !isAtWork && people.take(files)}
      >
        {t("co_authors.back_from.look_now")}
      </Button>
    </div>
  );
}

/** Names a file. */
function Ask({ people, choose }: Pick<Given, "people" | "choose">) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const [tries, setTries] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const file = pathFrom(typed);
  const wrong = file === "" ? "missing" : folderOf(file) === null ? "not-whole" : null;
  useEffect(() => {
    if (tries > 0) form.current?.querySelector("input")?.focus();
  }, [tries]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (wrong) return setTries(tries + 1);
    setTries(0);
    setTyped("");
    people.take([file]);
  };
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <PathInput
        label={t("co_authors.back_from.file")}
        name={t("co_authors.back_from.file")}
        help={t("co_authors.back_from.file_help")}
        value={typed}
        change={setTyped}
        choices={["file"]}
        choose={choose}
        wrong={tries > 0 && wrong ? t(`wrong.${wrong}`) : null}
      />
      <Button className="main-button" type="submit">
        {t("co_authors.back_from.run")}
      </Button>
    </form>
  );
}

/** What the files say, and the person's yes to it. */
function Shown({ came, people, isAtWork }: { came: Came; people: CoAuthorsOf; isAtWork: boolean }) {
  const { t } = useTranslation();
  const { files, look, failed, went } = came;
  const heading = useRef<HTMLHeadingElement>(null);
  // It takes the place of the button that asked for it, or of nothing where the file was dropped.
  useEffect(() => {
    const at = document.activeElement;
    const own = heading.current?.closest("section");
    // The page's title has the focus where the person did nothing yet but drop the file.
    const isHere = at?.matches("body, h1") || (own?.contains(at) ?? false);
    if ((look || failed) && isHere) heading.current?.focus();
  }, [look, failed]);
  if (!look && !failed) return null;
  const isRecorded = went === "recorded";
  return (
    <div className="came-back">
      <h3 ref={heading} tabIndex={-1}>
        {t(isRecorded ? "co_authors.look.recorded" : "co_authors.look.title")}
      </h3>
      {went === "changed" && (
        <p role="alert" className="wrong">
          {t("co_authors.look.changed")}
        </p>
      )}
      {failed && (
        <Not
          title={t(
            went === null
              ? "co_authors.look.failed"
              : went === "not-known"
                ? "co_authors.look.not_known"
                : "co_authors.look.not_recorded",
          )}
          done={failed}
        />
      )}
      {went === "refused" && !failed && !look?.refused && (
        <p role="alert" className="wrong">
          {t("co_authors.look.not_recorded")}
        </p>
      )}
      {look?.refused && went !== "changed" && (
        <p role="alert">
          <span className="wrong">
            {t(look.written ? "co_authors.look.partly" : "co_authors.look.refused")}
          </span>{" "}
          <EngineText>{look.refused.says}</EngineText>
        </p>
      )}
      {look?.files.map((one) => (
        <OneFile key={one.file} of={one} isRecorded={isRecorded || look.written} />
      ))}
      <Lines lines={look?.notes ?? []} />
      {look && !isRecorded && <Yes look={look} people={people} isAtWork={isAtWork} />}
      <div className="buttons">
        {!isRecorded && (
          <Button
            className="quiet-button"
            aria-disabled={isAtWork}
            onPress={() => !isAtWork && people.take(files)}
          >
            {t("co_authors.look.again")}
          </Button>
        )}
        <Button className="quiet-button" aria-disabled={isAtWork} onPress={() => people.leave()}>
          {t(isRecorded ? "co_authors.look.close" : "co_authors.look.leave")}
        </Button>
      </div>
    </div>
  );
}

function Yes({ look, people, isAtWork }: { look: Look; people: CoAuthorsOf; isAtWork: boolean }) {
  const { t } = useTranslation();
  const isAgain = look.refused?.code === "not-agreed";
  if (look.fingerprint === null || (look.refused && !isAgain)) return null;
  if (!hasNew(look)) return <p>{t("co_authors.look.nothing")}</p>;
  const names = [...new Set(look.files.map(({ by }) => by))];
  return (
    <>
      <p>
        {t("co_authors.look.word_of", { count: look.files.length })}{" "}
        <PersonText>{names.join(", ")}</PersonText>
      </p>
      <p>
        <Button
          className="main-button"
          aria-disabled={isAtWork}
          onPress={() => void people.record()}
        >
          {t("co_authors.look.yes")}
        </Button>
      </p>
    </>
  );
}
