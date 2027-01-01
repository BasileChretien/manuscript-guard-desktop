// A person reads the paper as one of the panel's reviewers: its text, which they can go through and select
// in, what they find beside it, and how it stands. They file it on their own yes, and it is sealed then.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { Card } from "../card.tsx";
import { TextInput } from "../commands/FieldInput.tsx";
import type { TextFile } from "../engine/texts.ts";
import { PersonText } from "../quoted.tsx";
import { FilesOfText } from "../write/FilesOfText.tsx";
import { Why } from "../write/WriteScreen.tsx";
import { FinishReading } from "./FinishReading.tsx";
import { FoundByPerson } from "./FoundByPerson.tsx";
import { Not } from "./NotRun.tsx";
import { type About, type NotRead, PaperToRead } from "./paper-to-read.ts";
import { ReadingNotKept } from "./ReadingNotKept.tsx";
import { missingOf, type Reading, type Readings } from "./readings.ts";

interface Given {
  readings: Readings;
  reading: Reading;
  /** Whether the engine does something for the panel. */
  held: boolean;
}

export function PersonReads({ readings, reading, held }: Given) {
  const { t } = useTranslation();
  const { paper, doing } = useSyncExternalStore(readings.subscribe, () => readings.state);
  const [tries, setTries] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const missing = tries > 0 ? missingOf(reading) : null;
  const { role, reviewer, remit, who, isBack, folder } = reading;
  useEffect(() => {
    if (tries === 0) return;
    body.current
      ?.querySelector<HTMLElement>("[data-invalid] :is(input, textarea, button)")
      ?.focus();
  }, [tries]);
  return (
    <Card title={t("reading.title", { reviewer: role ?? reviewer })} focused>
      <div className="buttons">
        <Button
          className="quiet-button"
          aria-disabled={doing === "filing"}
          onPress={() => doing !== "filing" && readings.leave()}
        >
          {t("reading.back")}
        </Button>
      </div>
      <p>{t("reading.says")}</p>
      <p className="description">
        {t("reading.looks_at")} <PersonText>{remit}</PersonText>
      </p>
      {isBack && <p className="note">{t("reading.is_back")}</p>}
      <ReadingNotKept readings={readings} folder={folder} />
      <div ref={body}>
        <TextInput
          label={t("reading.who")}
          help={t("reading.who_help")}
          value={who}
          change={(name) => readings.type({ who: name })}
          wrong={missing?.who ? t("wrong.missing") : null}
        />
        <p role="status" className="status">
          {paper === "reading" && t("reading.opening")}
          {paper instanceof PaperToRead && paper.names === "coming" && t("reading.names_come")}
        </p>
        {paper instanceof PaperToRead ? (
          <ThePaper {...{ readings, reading, held, paper, missing }} />
        ) : (
          paper !== null &&
          paper !== "reading" && <NotShown {...{ paper, held }} again={() => readings.show()} />
        )}
        <FinishReading
          {...{ readings, reading, held, missing }}
          tried={() => setTries(tries + 1)}
        />
      </div>
    </Card>
  );
}

function NotShown({
  paper,
  held,
  again,
}: {
  paper: NotRead;
  held: boolean;
  again: () => Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {paper.kind === "not-run" ? (
        <Not title={t("reading.not_shown")} done={paper.done} />
      ) : (
        <Why says={t("reading.not_shown")} why={paper.why} />
      )}
      <div className="buttons">
        <Button className="quiet-button" aria-disabled={held} onPress={() => !held && void again()}>
          {t("reading.again")}
        </Button>
      </div>
    </>
  );
}

interface PaperGiven extends Given {
  paper: PaperToRead;
  missing: ReturnType<typeof missingOf> | null;
}

/** Where the person is led: these words of the text, once more each time they ask. */
interface Led {
  about: About;
}

function ThePaper({ readings, reading, held, paper, missing }: PaperGiven) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const [led, setLed] = useState<Led | null>(null);
  const { files } = paper;
  const at = files.find((one) => one.file === chosen) ?? files[0] ?? null;
  const lead = useCallback((about: About) => {
    setChosen(about.file);
    setLed({ about });
  }, []);
  return (
    <>
      {readings.isOther && (
        <div role="alert" className="note">
          <p>{t("reading.changed")}</p>
          <Button className="quiet-button" onPress={() => readings.accept()}>
            {t("reading.changed_yes")}
          </Button>
        </div>
      )}
      {paper.names === "written" && <p className="note">{t("reading.names")}</p>}
      <p>{t("reading.not_here")}</p>
      <div className="write">
        <FilesOfText
          files={{ files: [...files], leftOut: [...paper.leftOut] }}
          gone={[]}
          at={at?.file ?? null}
          unsaved={[]}
          open={(file) => {
            setLed(null);
            setChosen(file);
          }}
        />
        <div className="write-text">
          {at === null && <p>{t("write.none")}</p>}
          {at && (
            <>
              <div className="write-head">
                <h2>
                  <PersonText>{at.file}</PersonText>
                </h2>
              </div>
              <div className="write-beside">
                <ReadSheet key={at.file} {...{ paper, at, led }} />
                <FoundByPerson
                  {...{ readings, reading, held, paper, missing, lead }}
                  selected={() => paper.selected(at.file)}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** One file of the paper, which cannot be changed here. */
function ReadSheet({ paper, at, led }: { paper: PaperToRead; at: TextFile; led: Led | null }) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const label = t("write.text_of", { file: at.file });
  useEffect(() => {
    const sheet = paper.sheet(at.file, label);
    if (host.current) sheet?.place(host.current);
    return () => sheet?.leave();
  }, [paper, at, label]);
  useEffect(() => {
    if (led?.about.file !== at.file) return;
    const place = paper.placeOf(led.about);
    if (place) paper.sheet(at.file, label)?.select(place);
  }, [paper, at, label, led]);
  return <div className="sheet" ref={host} />;
}
