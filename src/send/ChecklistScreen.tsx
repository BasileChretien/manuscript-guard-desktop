// One reporting guideline of the paper: its items in its own words, the paper beside them to select words
// in, and what the paper answers to the item the person is at.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Typed } from "../build/saved-first.tsx";
import { Card } from "../card.tsx";
import type { Capabilities } from "../engine/capabilities.ts";
import { Not } from "../panel/NotRun.tsx";
import { type NotGiven, PaperText } from "../panel/paper-to-read.ts";
import { ReadSheet } from "../panel/ReadSheet.tsx";
import { Pick as PickOne } from "../pick.tsx";
import type { Followed } from "../project/of-paper.ts";
import { OutsideText, PersonText } from "../quoted.tsx";
import { Why } from "../write/WriteScreen.tsx";
import { ChecksSay } from "./ChecksSay.tsx";
import type { ChecklistsOf } from "./checklist.ts";
import { ItemAnswer } from "./ItemAnswer.tsx";
import { ItemsOf } from "./ItemsOf.tsx";
import { besides, type Checklist, isAnswered, isHere, leftOf, listAt } from "./told-checklist.ts";

interface Given {
  lists: ChecklistsOf;
  /** The guideline's name. */
  name: string;
  project: Followed;
  /** The paper's text. What is said here is of what is saved. */
  text: Pick<Typed, "subscribe" | "unsaved">;
  capabilities: Capabilities;
  back: () => void;
}

export function ChecklistScreen(given: Given) {
  const { lists, name, project, capabilities, back } = given;
  const { t } = useTranslation();
  const { told, failed, old } = useSyncExternalStore(lists.subscribe, () => lists.state);
  useEffect(() => {
    const leave = lists.enter(project);
    const close = lists.open();
    return () => {
      close();
      leave();
    };
  }, [lists, project]);
  const list = listAt(told, name);
  return (
    <Card title={t("send.checklist.title", { name })} focused>
      <p>{t("send.checklist.says")}</p>
      <div className="buttons">
        <Button className="quiet-button" onPress={back}>
          {t("send.figure.back")}
        </Button>
      </div>
      {failed && <Not title={t("send.checklists.failed")} done={failed} />}
      {failed && told && <p className="note">{t("project.old")}</p>}
      {!told && !failed && <p role="status">{t("send.checklists.stands.reading")}</p>}
      {told && !(list && isHere(list)) && <p className="wrong">{t("send.checklist.gone")}</p>}
      {list && isHere(list) && (
        <>
          <About list={list} isOld={old && !failed} />
          <ChecksSay all={besides(list)} root={lists.root} capabilities={capabilities} />
          <Items {...given} list={list} />
        </>
      )}
    </Card>
  );
}

/** Whose words the items are, what its document says of their use, and how many are answered. That this is read
 * again is said in a line that is there: the paper below would move under the person's hand each time. */
function About({ list, isOld }: { list: Checklist; isOld: boolean }) {
  const { t } = useTranslation();
  const { long_name: inFull, version, source_url: source, licence, items } = list;
  const all = items.length;
  return (
    <>
      {inFull !== null && (
        <p>
          <OutsideText>{inFull}</OutsideText>
          {version !== null && (
            <>
              {" · "}
              <OutsideText>{version}</OutsideText>
            </>
          )}
        </p>
      )}
      {source !== null && (
        <p className="description">
          {t("send.checklist.source")} <OutsideText>{source}</OutsideText>
        </p>
      )}
      {licence !== null && (
        <p className="description">
          {t("send.checklist.licence")} <OutsideText>{licence}</OutsideText>
        </p>
      )}
      <p>
        <span role="status">
          {t("send.checklists.answered", { count: all - leftOf(list).length, all })}
        </span>{" "}
        {isOld && <span className="description">{t("send.checklists.old")}</span>}
      </p>
    </>
  );
}

function Items({ lists, text, capabilities, list }: Given & { list: Checklist }) {
  const { t } = useTranslation();
  const { paper } = useSyncExternalStore(lists.subscribe, () => lists.state);
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.length > 0);
  const { items } = list;
  // Where the person begins, and comes back to: the first that is not answered.
  const [at, setAt] = useState(() => (leftOf(list)[0] ?? items[0])?.id ?? null);
  const [file, setFile] = useState<string | null>(null);
  const item = items.find(({ id }) => id === at) ?? items[0] ?? null;
  const sheets = paper instanceof PaperText ? paper.files : [];
  const open = sheets.find((one) => one.file === file) ?? sheets[0] ?? null;
  const goTo = (id: string) => {
    if (id === item?.id) return;
    lists.turns();
    setAt(id);
  };
  // The next that is not answered, from here on and then from the top.
  const here = item ? items.indexOf(item) : 0;
  const next = [...items.slice(here + 1), ...items.slice(0, here)].find((one) => !isAnswered(one));
  return (
    <>
      {isUnsaved && <p className="note">{t("send.checklist.unsaved")}</p>}
      <div className="write checklist">
        <ItemsOf items={items} at={item?.id ?? null} open={goTo} />
        <div className="write-text">
          <div className="write-beside">
            <div className="paper-beside">
              {sheets.length > 1 && (
                <PickOne
                  label={t("send.checklist.file")}
                  help={t("send.checklist.file_help")}
                  value={open?.file ?? null}
                  pick={setFile}
                  wrong={null}
                  options={sheets.map((one) => ({
                    ...{ id: one.file, text: one.file },
                    shown: <PersonText>{one.file}</PersonText>,
                  }))}
                />
              )}
              <ThePaper paper={paper} again={() => lists.showPaper()} />
              {paper instanceof PaperText && open && (
                <ReadSheet key={open.file} {...{ paper }} at={open} led={null} />
              )}
            </div>
            {item && (
              <ItemAnswer
                key={item.id}
                {...{ lists, list, item, capabilities }}
                selected={() =>
                  paper instanceof PaperText && open
                    ? (paper.selected(open.file)?.quote ?? null)
                    : null
                }
                next={next ? () => goTo(next.id) : null}
              />
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** What is said of the paper's text above it, or in its place. */
function ThePaper({
  paper,
  again,
}: {
  paper: PaperText | NotGiven | "reading" | null;
  again: () => void;
}) {
  const { t } = useTranslation();
  if (paper === null) return null;
  if (paper === "reading") return <p role="status">{t("reading.opening")}</p>;
  if (paper instanceof PaperText) {
    if (paper.files.length === 0) return <p>{t("write.none")}</p>;
    if (paper.names === "shown") return null;
    return (
      <p className="note">{t(paper.names === "coming" ? "reading.names_come" : "reading.names")}</p>
    );
  }
  return (
    <>
      <Why says={t("reading.not_shown")} why={paper.why} />
      <div className="buttons">
        <Button className="quiet-button" onPress={again}>
          {t("reading.again")}
        </Button>
      </div>
    </>
  );
}
