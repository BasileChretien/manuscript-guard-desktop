// The changes that wait for the person's answer: what each would do to the text, what the engine says of
// it, and the model's reason. Nothing is written before they accept it, whole, in part or in their words.

import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { TextInput } from "../commands/FieldInput.tsx";
import { type Part, PURPOSES } from "../engine/proposed.ts";
import type { Finding } from "../findings/findings.ts";
import { OneFinding } from "../findings/OneFinding.tsx";
import { Pick as Choice } from "../pick.tsx";
import { EngineText, ModelText, PersonText } from "../quoted.tsx";
import type { Around } from "../write/around.ts";
import type { Led } from "../write/open-text.ts";
import type { Paper } from "../write/paper.ts";
import { NotGiven } from "./NotGiven.tsx";
import {
  type Answer,
  differencesOf,
  isLeft,
  type NotTaken,
  type Offer,
  type Proposals,
  piecesOf,
  type Taking,
  wordsOf,
} from "./proposals.ts";

/** The paper's text, in which a change is written. */
export type ChangedText = Pick<
  Paper,
  "subscribe" | "unsaved" | "take" | "lead" | "leadToMade" | "root" | "toUnsaved"
>;

export interface ProposedGiven {
  proposals: Proposals;
  text: ChangedText;
  /** Leads to where the text is written. */
  write: () => void;
}

export function Proposed({ proposals, text, write }: ProposedGiven) {
  const { t } = useTranslation();
  const title = useId();
  const { offers, last } = useSyncExternalStore(proposals.subscribe, () => proposals.state);
  const waiting = offers.filter((one) => one.isShown && one.answer === null);
  const answered = offers.find((one) => one.proposal.id === last);
  const typed = offers.filter((one) => one.own !== null && isLeft(one));
  const section = useRef<HTMLElement>(null);
  const count = useRef(waiting.length);
  useEffect(() => {
    // The one that was answered has gone, and the focus with it: it goes to the next one.
    if (waiting.length < count.current && document.activeElement === document.body) {
      const within = section.current;
      const next = within?.querySelector<HTMLElement>("h4") ?? within?.querySelector("div");
      next?.focus();
    }
    count.current = waiting.length;
  }, [waiting.length]);
  return (
    <section ref={section} className="proposed" aria-labelledby={waiting[0] ? title : undefined}>
      <div role="status" className="answered" tabIndex={-1}>
        {answered?.answer && <p>{t(`assistant.proposed.answered.${answered.answer}`)}</p>}
        {/* Heard as they come. The heading below says it to who sees. */}
        {waiting.length > 0 && (
          <span className="unseen">{t("assistant.proposed.title", { count: waiting.length })}</span>
        )}
      </div>
      {answered && isIn(answered.answer) && (
        <Shows
          lead={() => text.leadToMade(answered.proposal.file, wordsOf(answered))}
          write={write}
        />
      )}
      {typed.map(({ proposal, own }) => (
        <div key={proposal.id} className="note typed">
          <p>{t("assistant.proposed.typed")}</p>
          <blockquote dir="auto">
            <PersonText>{own}</PersonText>
          </blockquote>
        </div>
      ))}
      {waiting.length > 0 && (
        <>
          <h3 id={title}>{t("assistant.proposed.title", { count: waiting.length })}</h3>
          <p>
            {t("assistant.proposed.says")} {t("assistant.proposed.compares")}
          </p>
          {waiting.map((one) => (
            <One
              key={one.proposal.id}
              offer={one}
              proposals={proposals}
              text={text}
              write={write}
            />
          ))}
        </>
      )}
    </section>
  );
}

const isIn = (answer: Answer | null): boolean =>
  answer === "as proposed" || answer === "in part" || answer === "changed";

function One({ offer, proposals, text, write }: ProposedGiven & { offer: Offer }) {
  const { t } = useTranslation();
  const title = useId();
  const { proposal, talk, own, doing, trouble } = offer;
  const { id, file, section, why, report } = proposal;
  const isUnsaved = useSyncExternalStore(text.subscribe, () => text.unsaved.includes(file));
  const isBusy = doing !== null;
  return (
    <article className="change" aria-labelledby={title}>
      <h4 id={title} tabIndex={-1}>
        <PersonText>{file}</PersonText>
        {section !== null && (
          <>
            {" "}
            <PersonText>{section}</PersonText>
          </>
        )}
      </h4>
      {talk === null && <p className="note">{t("assistant.proposed.again")}</p>}
      <Report findings={report.findings} folder={text.root} />
      {offer.purpose === "translation" && (
        <p className="note">{t("assistant.proposed.translation")}</p>
      )}
      <Change pieces={piecesOf(offer)} isOwn={own !== null} />
      {why !== null && (
        <p>
          {t("assistant.proposed.why")} <ModelText>{why}</ModelText>
        </p>
      )}
      {own === null ? (
        <Differences
          taking={offer}
          tick={(part, isTaken) => proposals.tick(id, part, isTaken)}
          isBusy={isBusy}
        />
      ) : (
        <TextInput
          label={t("assistant.proposed.own")}
          help={t("assistant.proposed.own_help")}
          wrong={null}
          long
          value={own}
          change={(words) => proposals.word(id, words)}
        />
      )}
      <For offer={offer} proposals={proposals} />
      {isUnsaved && <p className="note">{t("assistant.proposed.unsaved")}</p>}
      {trouble && <NotDone trouble={trouble} text={text} write={write} />}
      <p role="status" className="status">
        {doing && t(`assistant.proposed.doing.${doing}`)}
      </p>
      <div className="buttons">
        <Button
          className="main-button"
          aria-describedby={title}
          aria-disabled={isBusy}
          onPress={() => void proposals.take(id, text)}
        >
          {t(isUnsaved ? "assistant.proposed.save_and_accept" : "assistant.proposed.accept")}
        </Button>
        <Button
          className="quiet-button"
          aria-describedby={title}
          aria-disabled={isBusy}
          onPress={() => void proposals.leave(id)}
        >
          {t("assistant.proposed.leave")}
        </Button>
        <Button
          className="quiet-button"
          aria-describedby={title}
          aria-disabled={isBusy}
          onPress={() => proposals.word(id, own === null ? wordsOf(offer) : null)}
        >
          {t(own === null ? "assistant.proposed.word" : "assistant.proposed.unword")}
        </Button>
        <Shows lead={() => text.lead(file, proposal.passage)} write={write} />
      </div>
    </article>
  );
}

interface ShowsGiven {
  /** Has the text show it when the person comes there. */
  lead: () => Promise<Led>;
  says?: string;
  write: () => void;
}

/** Leads to words of the text, where they stand. Where that is not known the person is told so here, and
 * is not left to look at whatever the text happens to show. */
export function Shows({ lead, says, write }: ShowsGiven) {
  const { t } = useTranslation();
  const [isUnknown, setUnknown] = useState(false);
  const go = async () => {
    const isKnown = (await lead()) !== "not-known";
    setUnknown(!isKnown);
    if (isKnown) write();
  };
  return (
    <>
      <Button className="quiet-button" onPress={() => void go()}>
        {says ?? t("assistant.proposed.see")}
      </Button>
      {isUnknown && (
        <div role="alert" className="note no-place">
          <p>{t("assistant.proposed.no_place")}</p>
          <Button className="quiet-button" onPress={write}>
            {t("build.to_text")}
          </Button>
        </div>
      )}
    </>
  );
}

/** What the engine found in the change, which stands above it. */
export function Report({ findings, folder }: { findings: readonly Finding[]; folder: string }) {
  const { t } = useTranslation();
  if (findings.length === 0) return null;
  return (
    <>
      <p>{t("assistant.proposed.report")}</p>
      <ul className="findings">
        {findings.map((one, at) => (
          // Two findings can share a key.
          // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
          <li key={`${one.key} ${at}`} data-severity={one.severity}>
            {/* It is of the change, and stands above it, so no place is said. */}
            <OneFinding finding={one} folder={folder} from={null} where={() => null}>
              {null}
            </OneFinding>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Whose words come, as they are marked: a model's, unless another wrote them. */
type Words = typeof ModelText;

interface ChangeGiven {
  pieces: readonly Part[];
  /** Whether the person wrote what comes. */
  isOwn: boolean;
  Theirs?: Words;
  /** The rest of its paragraph, where that is known. */
  around?: Around | null;
}

/** The passage as it is and as it would be. What goes is struck through and what comes is underlined,
 * which the page says, and a screen reader hears before each. */
export function Change({ pieces, isOwn, Theirs = ModelText, around = null }: ChangeGiven) {
  const { t } = useTranslation();
  return (
    <>
      <p className="legend">{t("assistant.proposed.legend")}</p>
      <blockquote className="changed" dir="auto">
        {around && <PersonText>{around.before}</PersonText>}
        {pieces.map((one, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: they are the pieces of one text, in order
          <Piece key={at} piece={one} Comes={isOwn ? PersonText : Theirs} />
        ))}
        {around && <PersonText>{around.after}</PersonText>}
      </blockquote>
    </>
  );
}

function Piece({ piece: { was, now }, Comes }: { piece: Part; Comes: Words }) {
  if (was === now) return <PersonText>{was}</PersonText>;
  return (
    <>
      {was !== "" && (
        <del>
          <Said as="goes" />
          <PersonText>{visible(was)}</PersonText>
        </del>
      )}
      {now !== "" && (
        <ins>
          <Said as="comes" />
          <Comes>{visible(now)}</Comes>
        </ins>
      )}
    </>
  );
}

function Said({ as }: { as: "goes" | "comes" }) {
  const { t } = useTranslation();
  return <span className="unseen"> {t(`assistant.proposed.${as}`)} </span>;
}

/** A line end that goes or comes is shown by a sign, as nothing else would be seen of it. */
const visible = (text: string): string => (/\S/.test(text) ? text : text.replaceAll("\n", "↵\n"));

/** Each difference, to be taken or not, where there are several. */
export function Differences({
  taking: { proposal, left },
  tick,
  isBusy,
  Theirs = ModelText,
}: {
  taking: Taking;
  tick: (part: number, isTaken: boolean) => void;
  isBusy: boolean;
  Theirs?: Words;
}) {
  const { t } = useTranslation();
  const places = differencesOf(proposal);
  if (places.length < 2) return null;
  return (
    <fieldset className="differences">
      <legend>{t("assistant.proposed.parts")}</legend>
      {places.map((at) => {
        const part = proposal.parts[at];
        return (
          part && (
            <label key={at}>
              <input
                type="checkbox"
                checked={!left.includes(at)}
                aria-disabled={isBusy}
                onChange={({ target }) => tick(at, target.checked)}
              />
              <span>
                <Side as="goes" text={part.was} Of={PersonText} />
                <Side as="comes" text={part.now} Of={Theirs} />
              </span>
            </label>
          )
        );
      })}
    </fieldset>
  );
}

function Side({ as, text, Of }: { as: "goes" | "comes"; text: string; Of: Words }) {
  const { t } = useTranslation();
  if (text === "") return null;
  const Mark = as === "goes" ? "del" : "ins";
  const words: ReactNode = /\S/.test(text) ? (
    <Mark>
      <Of>{text}</Of>
    </Mark>
  ) : (
    t("assistant.proposed.blank")
  );
  return (
    <span className="takes">
      {t(`assistant.proposed.${as}`)} {words}
    </span>
  );
}

/** What the change is for, which the model said and the person can put right. */
function For({
  offer: {
    purpose,
    proposal: { id },
  },
  proposals,
}: {
  offer: Offer;
  proposals: Proposals;
}) {
  const { t } = useTranslation();
  return (
    <details>
      <summary>
        {t("assistant.proposed.record")} {t(`assistant.proposed.purposes.${purpose}`)}
      </summary>
      <Choice
        label={t("assistant.proposed.purpose")}
        help={t("assistant.proposed.purpose_help")}
        value={purpose}
        pick={(chosen) => {
          const now = PURPOSES.find((one) => one === chosen);
          if (now) proposals.isFor(id, now);
        }}
        wrong={null}
        options={PURPOSES.map((one) => {
          const says = t(`assistant.proposed.purposes.${one}`);
          return { id: one, text: says, shown: says };
        })}
      />
    </details>
  );
}

/** Why the change is not in the text, though the person accepted it. */
export function NotDone({
  trouble,
  text,
  write,
}: Pick<ProposedGiven, "text" | "write"> & { trouble: NotTaken }) {
  const { t } = useTranslation();
  if (trouble.kind === "unreadable") {
    return (
      <p role="alert" className="wrong">
        {t("assistant.proposed.not_taken.unreadable")}
      </p>
    );
  }
  const title = t("assistant.proposed.not_taken.title");
  if (trouble.kind === "refused" || trouble.kind === "unsent" || trouble.kind === "lost") {
    return <NotGiven title={title} got={trouble} />;
  }
  const isGone = trouble.kind === "changed" && trouble.digest === null;
  const why = trouble.kind === "not-opened" ? trouble.why : null;
  return (
    <div role="alert" className="not-taken">
      <p className="wrong">
        {title} {t(`assistant.proposed.not_taken.${isGone ? "gone" : trouble.kind}`)}{" "}
        {trouble.kind === "not-taken" && <EngineText>{trouble.said}</EngineText>}
        {why?.kind === "refused" && <EngineText>{why.said}</EngineText>}
      </p>
      {trouble.kind === "not-taken" && (
        <Report findings={trouble.report?.findings ?? []} folder={text.root} />
      )}
      {(trouble.kind === "unsettled" || trouble.kind === "changed") && (
        <Button
          className="quiet-button"
          onPress={() => {
            if (trouble.kind === "unsettled") text.toUnsaved();
            write();
          }}
        >
          {t("build.to_text")}
        </Button>
      )}
    </div>
  );
}
