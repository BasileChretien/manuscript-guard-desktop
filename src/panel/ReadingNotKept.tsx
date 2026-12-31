import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { OutsideText } from "../quoted.tsx";
import type { Readings } from "./readings.ts";

/** What went wrong with keeping what a person read and did not finish. */
export function ReadingNotKept({ readings, folder }: { readings: Readings; folder: string }) {
  const { t } = useTranslation();
  useSyncExternalStore(readings.subscribe, () => readings.state);
  const wrong = readings.notKept(folder);
  if (!wrong) return null;
  return (
    <p className="wrong" role="alert">
      {t(`reading.not_kept.${wrong.what}`)}{" "}
      {wrong.said !== null && <OutsideText>{wrong.said}</OutsideText>}
    </p>
  );
}
