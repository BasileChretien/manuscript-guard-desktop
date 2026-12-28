// "Put a result here" and "Cite a work": all there is to choose, with a search, and where it goes.

import { useEffect, useId, useState, useSyncExternalStore } from "react";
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
import type { OpenText } from "./open-text.ts";
import type { Here } from "./place.ts";
import { around, type Choice, choicesOf, type What } from "./putting.ts";
import type { Usable } from "./usable.ts";
import type { Listed } from "./usable-now.ts";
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
  const [got, setGot] = useState<Listed | null>(null);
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
            <Choose all={all} usable={got.usable} text={text} what={what} close={close} />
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

interface ToShow {
  id: string;
  /** What is written over in the text. */
  over: Here;
  /** What its codes are shown as. In LaTeX they stay as they are written. */
  usable: Usable | null;
}

/** The words it comes between, or those it takes the place of. */
function Where({ id, over: place, usable }: ToShow) {
  const { t } = useTranslation();
  const { before, over, after } = around(place, usable);
  if (before + over + after === "") return <p id={id}>{t("write.put.alone")}</p>;
  return (
    <p id={id}>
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
  text: OpenText;
  what: What;
  close: Given["close"];
}

function Choose({ all, usable, text, what, close }: ToChoose) {
  const { t } = useTranslation();
  const where = useId();
  const { from, to } = text.placeFor(what, usable);
  const over = { text: text.here.text, from, to };
  const [looked, look] = useState(() => toLookFor(all, over));
  const choose = ({ of }: Choice) => {
    text.put(of, usable);
    close(true);
  };
  const found = sought(all, looked);
  const rows = found.slice(0, MOST);
  return (
    <Autocomplete inputValue={looked} onInputChange={look}>
      <Where id={where} over={over} usable={text.format === "markdown" ? usable : null} />
      <SearchField
        className="field"
        aria-describedby={where}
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

/** What it takes the place of is looked for from the start, where that finds anything: a number typed by
 * hand, or what was typed of a name. Whoever changes a whole name wants another. */
function toLookFor(all: readonly Choice[], { text, from, to }: Here): string {
  const over = text.slice(from, to).trim();
  return all.some(({ name }) => name === over) || sought(all, over).length === 0 ? "" : over;
}

function Row({ of: { of, name, shown }, usable }: { of: Choice; usable: Usable }) {
  const { t } = useTranslation();
  return (
    <>
      <PersonText>
        <b>{shown || name}</b> {shown && <code>{name}</code>}
      </PersonText>
      <span className="put-about">
        {of.title && <PersonText>{of.title}</PersonText>}
        {!of.title && of.kind !== "work" && (
          <>
            {t(`write.code.kind.${of.kind}`)} <More of={of} usable={usable} />
          </>
        )}
      </span>
    </>
  );
}
