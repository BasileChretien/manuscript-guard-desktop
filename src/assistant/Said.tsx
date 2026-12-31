// One turn: what the person said, the model's words as plain text, and a line for each use of a tool,
// which opens to what the model was given of it, and says what became of a change it proposed. Each
// stands under the name of the model it is of.

import { Fragment, memo, type ReactNode, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../box.tsx";
import { EngineText, ModelText, PersonText } from "../quoted.tsx";
import type { Proposals } from "./proposals.ts";
import type { Turn, Use } from "./turns.ts";

interface Given {
  turn: Turn;
  tools: ReadonlyMap<string, string>;
  proposals: Proposals;
  children: ReactNode;
}

export const Said = memo(({ turn, tools, proposals, children }: Given) => {
  const { t } = useTranslation();
  const { said, pieces, sent, received, ended } = turn;
  return (
    <article className="turn">
      <h3>{t("assistant.talk.you")}</h3>
      <p className="spoken" dir="auto">
        <PersonText>{said}</PersonText>
      </p>
      {pieces.map((one, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a piece stays where it is, and has no name
        <Fragment key={at}>
          {one.model !== pieces[at - 1]?.model && (
            <h3>
              <PersonText>{one.model}</PersonText>
            </h3>
          )}
          {one.kind === "words" ? (
            <p className="spoken">
              <ModelText>{one.text}</ModelText>
            </p>
          ) : (
            <Used use={one} tools={tools} proposals={proposals} over={ended !== null} />
          )}
        </Fragment>
      ))}
      {children}
      {(sent !== null || received !== null) && (
        <p className="counted">
          {sent !== null && t("assistant.talk.sent", { count: sent })}{" "}
          {received !== null && t("assistant.talk.received", { count: received })}{" "}
          {t("assistant.talk.counted")}
        </p>
      )}
    </article>
  );
});

interface UsedGiven {
  use: Use;
  tools: ReadonlyMap<string, string>;
  proposals: Proposals;
  /** Whether the turn has ended, after which nothing more comes of it. */
  over: boolean;
}

function Used({ use: { tool, given, waits, answer }, tools, proposals, over }: UsedGiven) {
  const { t } = useTranslation();
  const title = tools.get(tool);
  const doing = over ? "unfinished" : waits === null ? "reads" : "waits";
  const proposal = answer?.proposal ?? null;
  return (
    <div className="use">
      <details>
        <summary>
          {title ? <EngineText>{title}</EngineText> : <ModelText>{tool}</ModelText>}{" "}
          {answer?.line && (
            <span className="where">
              <EngineText>{answer.line}</EngineText>
            </span>
          )}{" "}
          {answer?.failed && <span className="chip">{t("assistant.use.failed")}</span>}
          {!answer && <span className="chip">{t(`assistant.use.${doing}`)}</span>}
          {proposal !== null && proposal !== "unreadable" && (
            <Became id={proposal.id} proposals={proposals} />
          )}
        </summary>
        {given === null ? (
          <p>{t("assistant.use.unasked")}</p>
        ) : (
          <>
            <p>{t("assistant.use.asked")}</p>
            <Box label={t("assistant.use.asked")}>
              <ModelText>{JSON.stringify(given, null, 2)}</ModelText>
            </Box>
          </>
        )}
        {answer ? (
          <>
            <p>{t("assistant.use.given")}</p>
            <Box label={t("assistant.use.given")}>
              <EngineText>{answer.text}</EngineText>
            </Box>
          </>
        ) : (
          <p>{t("assistant.use.nothing")}</p>
        )}
      </details>
      {proposal === "unreadable" && <p className="note">{t("assistant.proposed.unreadable")}</p>}
      {answer && answer.found.length > 0 && (
        <div className="note">
          <p>{t("assistant.use.found")}</p>
          <ul>
            {answer.found.map((one) => (
              <li key={one}>
                <EngineText>{one}</EngineText>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** What became of a change. */
function Became({ id, proposals }: { id: string; proposals: Proposals }) {
  const { t } = useTranslation();
  const { offers } = useSyncExternalStore(proposals.subscribe, () => proposals.state);
  const offer = offers.find((one) => one.proposal.id === id);
  if (!offer) return null;
  const became = offer.answer ?? (offer.isShown ? "waits" : "later");
  return <span className="chip">{t(`assistant.proposed.chips.${became}`)}</span>;
}
