// What was found in the text that is open, beside it: the same words, hint and button as on the page of
// a report, each leading to its place in the text.

import {
  type ReactNode,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useSyncExternalStore,
} from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import type { Capabilities, Command } from "../engine/capabilities.ts";
import type { LiveChecks } from "../engine/live.ts";
import type { Format } from "../engine/texts.ts";
import type { Part } from "../findings/findings.ts";
import { Answer, GateName, OneFinding, Where } from "../findings/OneFinding.tsx";
import type { ProjectState } from "../project/project.ts";
import { EngineText } from "../quoted.tsx";
import { Because, Log } from "../stopped.tsx";
import type { FoundState, Here, Mark } from "./found-in-text.ts";
import type { OpenText } from "./open-text.ts";

/** What the page of a text is given for its findings. */
export interface ForFindings {
  live: LiveChecks;
  /** The project, with what its check found and whether that is from before a change. */
  project: ProjectState;
  /** Its own folder. */
  root: string;
  capabilities: Capabilities;
  /** Opens the tool that answers a finding. */
  open: (command: Command) => void;
}

export function FoundHere({ text, given }: { text: OpenText; given: ForFindings }) {
  const { t } = useTranslation();
  const { findings, format } = text;
  const now = useSyncExternalStore(findings.subscribe, () => findings.state);
  // There can be many, and they may come at every word: to draw them never holds up what is typed.
  const found = useDeferredValue(now);
  const { unsaved, other } = useSyncExternalStore(text.subscribe, () => text.state);
  const panel = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useKeys((back) => findings.lead(back));
  // The one the cursor is at. Found again a moment later, it is the same.
  const current = found.findings.find((one) => isAt(one, found.at))?.finding.key;
  useEffect(() => {
    // Only for who is in the text: the cursor is somewhere also before the person came to it.
    if (current === undefined || !document.activeElement?.closest(".sheet")) return;
    const one = panel.current?.querySelector("li[aria-current]");
    if (panel.current && one) reveal(panel.current, one);
  }, [current]);
  const { live, project } = given;
  const isCurrent = found.checked && !project.old.check && !unsaved && other === null;
  return (
    <section
      className="found"
      aria-label={t("write.found.title")}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: with no focus the keyboard cannot scroll it
      tabIndex={0}
      ref={panel}
    >
      <h3 ref={title} tabIndex={-1}>
        {t("write.found.title")}
      </h3>
      <Live live={live} format={format} toTitle={() => title.current?.focus()} />
      <HowOld project={project} />
      <Led led={now.led} />
      {found.marks.length > 0 && <p>{t("write.found.keys")}</p>}
      {found.findings.length === 0 && isCurrent && <p>{t("write.found.nothing")}</p>}
      {found.findings.length > 0 && (
        <List found={found} go={(mark) => findings.go(mark)} given={given} />
      )}
    </section>
  );
}

/** Whether this mark is one of its places. */
const isAt = ({ places }: Here, at: Mark | null): boolean =>
  at !== null && places.some(({ mark }) => mark === at);

/** The keys that lead from one to the next, wherever the person is on the page. In a word that is being
 * written with an input method they are that method's. */
function useKeys(lead: (back: boolean) => void): void {
  const press = useEffectEvent((event: KeyboardEvent) => {
    const { key, isComposing, ctrlKey, altKey, metaKey, shiftKey } = event;
    if (key !== "F8" || isComposing || ctrlKey || altKey || metaKey) return;
    event.preventDefault();
    if (!document.querySelector("[role=alertdialog]")) lead(shiftKey);
  });
  useEffect(() => {
    const hear = (event: KeyboardEvent) => press(event);
    document.addEventListener("keydown", hear);
    return () => document.removeEventListener("keydown", hear);
  }, []);
}

/** Has it in view in the panel, and leaves the page where it is. */
function reveal(panel: Element, one: Element): void {
  const [box, it] = [panel.getBoundingClientRect(), one.getBoundingClientRect()];
  if (it.top < box.top) panel.scrollTop += it.top - box.top;
  else if (it.bottom > box.bottom) {
    panel.scrollTop += Math.min(it.bottom - box.bottom, it.top - box.top);
  }
}

/** Whether the text is read as it is typed. */
function Live({
  live,
  format,
  toTitle,
}: {
  live: LiveChecks;
  format: Format;
  /** Takes the focus from a button that goes. */
  toTitle: () => void;
}) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(live.subscribe, () => live.state);
  const { kind } = state;
  const says = format === "latex" && kind !== "stopped" ? "latex" : kind;
  return (
    <>
      <p role="status">{says !== "off" && t(`write.live.${says}`)}</p>
      {kind === "stopped" && (
        <>
          <Button
            className="quiet-button"
            onPress={() => {
              toTitle();
              live.start();
            }}
          >
            {t("write.live.start")}
          </Button>
          <details>
            <summary>{t("write.live.why")}</summary>
            <Because reason={state.reason} />
            <Log log={state.log} level="h4" />
          </details>
        </>
      )}
    </>
  );
}

/** How what the check of the paper found stands to its files as they are now. */
function HowOld({ project: { report, old, doing, failed } }: { project: ProjectState }) {
  const { t } = useTranslation();
  const isFirst = report === null && doing !== null;
  return (
    <p role="status">
      {failed?.command === "check"
        ? t("write.found.failed")
        : (isFirst && t("project.doing.check")) || (old.check && t("write.found.last"))}
    </p>
  );
}

/** Where the person was led, for who does not see the cursor move. */
function Led({ led }: { led: FoundState["led"] }) {
  const { t } = useTranslation();
  return (
    <p role="status">
      {led && (
        // The same words are said again only where they are put there anew.
        <span key={led.times}>
          {led.to === null ? (
            t("write.found.nowhere")
          ) : (
            <>
              {t("write.found.led", { number: led.to.number, count: led.to.of })}{" "}
              <EngineText>{led.to.says}</EngineText>
            </>
          )}
        </span>
      )}
    </p>
  );
}

function List({
  found: { findings, at },
  go,
  given,
}: {
  found: FoundState;
  go: (mark: Mark) => void;
  given: ForFindings;
}) {
  const { t } = useTranslation();
  return (
    <ul className="findings" aria-label={t("write.found.title")}>
      {findings.map((one, number) => (
        <li
          // Two findings can share a key.
          // biome-ignore lint/suspicious/noArrayIndexKey: the key and the place tell them apart
          key={`${one.finding.key} ${number}`}
          data-severity={one.finding.severity}
          aria-current={isAt(one, at) ? "true" : undefined}
        >
          <One here={one} go={go} given={given} />
        </li>
      ))}
    </ul>
  );
}

function One({
  here: { finding, places },
  go,
  given: { root, capabilities, open },
}: {
  here: Here;
  go: (mark: Mark) => void;
  given: ForFindings;
}) {
  const { t } = useTranslation();
  const says = useId();
  const { gate, section, parts } = finding;
  const where = (part: Part): ReactNode => {
    // A finding on one place says that place itself.
    const one = part === finding && parts.length === 1 ? parts[0] : part;
    const mark = places.find((place) => place.part === one)?.mark;
    if (!mark)
      return part === finding && places.length > 0 ? null : <Where part={part} folder={root} />;
    return (
      <Button className="quiet-button" aria-describedby={says} onPress={() => go(mark)}>
        {t("write.found.go")}
      </Button>
    );
  };
  return (
    <OneFinding
      finding={finding}
      folder={root}
      saysId={says}
      from={
        section === null ? (
          <GateName id={gate} capabilities={capabilities} />
        ) : (
          <EngineText>{section}</EngineText>
        )
      }
      where={where}
    >
      <Answer finding={finding} capabilities={capabilities} tool="check" open={open} />
    </OneFinding>
  );
}
