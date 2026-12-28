// "Put a result here" and "Cite a work": all there is to choose, with a search, and where it goes.

import { useEffect, useState, useSyncExternalStore } from "react";
import { Autocomplete } from "react-aria-components/Autocomplete";
import { Button } from "react-aria-components/Button";
import { Dialog } from "react-aria-components/Dialog";
import { Heading } from "react-aria-components/Heading";
import { Input } from "react-aria-components/Input";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Modal, ModalOverlay } from "react-aria-components/Modal";
import { SearchField } from "react-aria-components/SearchField";
import { useTranslation } from "react-i18next";
import type { LiveChecks } from "../engine/live.ts";
import { PersonText } from "../quoted.tsx";
import { More } from "./CodeHere.tsx";
import { sought } from "./offers.ts";
import type { OpenText, ToPut } from "./open-text.ts";
import { around, type Choice, choicesOf, type What } from "./putting.ts";
import type { Usable } from "./usable.ts";
import { Why } from "./WriteScreen.tsx";

/** The most that stand in the list. A person looks through no more, and the window would slow down. */
export const MOST = 100;

interface Given {
  text: OpenText;
  live: LiveChecks;
  what: What;
  /** Closes it, once one was put in the text or for nothing. */
  close: (isPut: boolean) => void;
}

/** Over the page until one is chosen. */
export function PutOne({ text, live, what, close }: Given) {
  const { t } = useTranslation();
  const { kind } = useSyncExternalStore(live.subscribe, () => live.state);
  const [got, setGot] = useState<ToPut | null>(null);
  // Asked again once the checks run, since the list comes from them.
  useEffect(() => {
    setGot(null);
    if (kind === "starting") return;
    let isHere = true;
    void text.toPut().then((now) => isHere && setGot(now));
    return () => {
      isHere = false;
    };
  }, [text, kind]);
  const all = got?.usable ? choicesOf(got.usable, what) : null;
  return (
    <ModalOverlay className="veil" isOpen onOpenChange={(open) => !open && close(false)}>
      <Modal className="modal">
        <Dialog className="card put">
          <Heading slot="title" level={2}>
            {t(`write.put.${what}.title`)}
          </Heading>
          <Where text={text} usable={got?.usable ?? null} />
          {!got && <p role="status">{t("write.put.asking")}</p>}
          {got?.why && <Why says={t("write.put.unread")} why={got.why} />}
          {got && !got.usable && !got.why && (
            <div role="alert">
              <p>{t("write.put.stopped")}</p>
              <Button className="quiet-button" onPress={live.start}>
                {t("write.live.start")}
              </Button>
            </div>
          )}
          {all?.length === 0 && <p role="alert">{t(`write.put.${what}.none`)}</p>}
          {got?.usable && all && all.length > 0 && (
            <Choose
              all={all}
              usable={got.usable}
              what={what}
              first={text.here.text.slice(text.here.from, text.here.to).trim()}
              choose={(one) => {
                text.put(one.of, got);
                close(true);
              }}
            />
          )}
          <div className="buttons">
            <Button className="quiet-button" onPress={() => close(false)}>
              {t("write.put.close")}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** The words it comes between, or those it takes the place of. */
function Where({ text, usable }: { text: OpenText; usable: Usable | null }) {
  const { t } = useTranslation();
  // In LaTeX the codes stay as they are written.
  const { before, over, after } = around(text.here, text.format === "markdown" ? usable : null);
  if (before + over + after === "") return <p>{t("write.put.alone")}</p>;
  return (
    <p>
      {over ? t("write.put.over", { over }) : t("write.put.between")}{" "}
      <PersonText>
        {before}
        {over ? (
          <mark>{over}</mark>
        ) : (
          <span className="put-here" role="img" aria-label={t("write.put.here")} />
        )}
        {after}
      </PersonText>
    </p>
  );
}

interface ToChoose {
  all: readonly Choice[];
  usable: Usable;
  what: What;
  /** What is selected in the text, and is looked for where that finds anything. */
  first: string;
  choose: (one: Choice) => void;
}

function Choose({ all, usable, what, first, choose }: ToChoose) {
  const { t } = useTranslation();
  const [looked, look] = useState(() => (sought(all, first).length > 0 ? first : ""));
  const found = sought(all, looked);
  const rows = found.slice(0, MOST);
  return (
    <Autocomplete inputValue={looked} onInputChange={look}>
      <SearchField
        className="field"
        autoFocus
        onSubmit={() => {
          // What was looked for from the start has no row that Enter would take.
          const [only] = found;
          if (only && found.length === 1) choose(only);
        }}
      >
        <Label>{t(`write.put.${what}.look`)}</Label>
        <Input />
      </SearchField>
      <p role="status" className="status">
        {found.length > MOST
          ? t("write.put.most", { most: MOST, all: found.length })
          : t("write.put.found", { count: found.length })}
      </p>
      <ListBox
        className="put-list"
        aria-label={t(`write.put.${what}.list`)}
        onAction={(name) => {
          const one = found.find((other) => other.name === name);
          if (one) choose(one);
        }}
      >
        {rows.map((one) => (
          <ListBoxItem key={one.name} id={one.name} textValue={`${one.shown} ${one.name}`}>
            <Row of={one} usable={usable} />
          </ListBoxItem>
        ))}
      </ListBox>
    </Autocomplete>
  );
}

function Row({ of: { of, name, shown }, usable }: { of: Choice; usable: Usable }) {
  const { t } = useTranslation();
  return (
    <>
      <PersonText>
        <b>{shown || name}</b> {shown && <code>{name}</code>}
      </PersonText>
      <span className="put-about">
        {of.title ? (
          <PersonText>{of.title}</PersonText>
        ) : (
          <>
            {t(`write.code.kind.${of.kind}`)}{" "}
            {of.kind !== "work" && <More of={of} usable={usable} />}
          </>
        )}
      </span>
    </>
  );
}
