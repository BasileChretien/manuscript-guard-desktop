import { useId } from "react";
import { Button } from "react-aria-components/Button";
import { useTranslation } from "react-i18next";
import { OutsideText } from "../quoted.tsx";
import { type Item, isAnswered } from "./told-checklist.ts";

interface Group {
  section: string | null;
  its: readonly Item[];
}

/** The items that stand one after the other under the same heading of the guideline. */
function groupsOf(items: readonly Item[]): readonly Group[] {
  const starts = items.flatMap((one, at) =>
    at === 0 || one.section !== items[at - 1]?.section ? [at] : [],
  );
  return starts.map((from, at) => ({
    section: items[from]?.section ?? null,
    its: items.slice(from, starts[at + 1]),
  }));
}

/** What is said of one that has an answer. */
function saysOf(one: Item) {
  if (!isAnswered(one)) return "left";
  return one.state === "excluded" ? "excluded" : "answered";
}

interface Given {
  items: readonly Item[];
  /** The one the person is at. */
  at: string | null;
  open: (id: string) => void;
}

/** The items of a guideline in its own order, each with whether the paper answers it. */
export function ItemsOf({ items, at, open }: Given) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <nav className="write-files" aria-label={t("send.checklist.items")}>
      {groupsOf(items).map(({ section, its }, place) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two groups can have one heading
        <div key={place}>
          {section !== null && (
            <h2 id={`${id}${place}`}>
              <OutsideText>{section}</OutsideText>
            </h2>
          )}
          <ul aria-labelledby={section === null ? undefined : `${id}${place}`}>
            {its.map((one) => (
              <li key={one.id}>
                <Button
                  aria-current={one.id === at ? "page" : "false"}
                  onPress={() => open(one.id)}
                >
                  <OutsideText>
                    {one.id} {one.topic}
                  </OutsideText>
                  {one.state !== "unanswered" && (
                    <>
                      {" "}
                      <span className="chip" data-stands={isAnswered(one) ? "done" : "left"}>
                        {t(`send.checklist.states.${saysOf(one)}`)}
                      </span>
                    </>
                  )}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
