import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { FieldError } from "react-aria-components/FieldError";
import { Label } from "react-aria-components/Label";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select, SelectValue } from "react-aria-components/Select";
import { Text } from "react-aria-components/Text";
import { useTranslation } from "react-i18next";

export interface Offered {
  id: string;
  /** What a screen reader says, and what is searched as the person types. */
  text: string;
  shown: ReactNode;
}

interface Given {
  label: string;
  help: string;
  /** The one that is chosen, or null. */
  value: string | null;
  pick: (id: string) => void;
  wrong: string | null;
  options: readonly Offered[];
}

/** A field with one choice of a list. */
export function Pick({ label, help, value, pick, wrong, options }: Given) {
  const { t } = useTranslation();
  const now = options.find((one) => one.id === value);
  return (
    <Select
      className="field"
      selectedKey={value}
      onSelectionChange={(key) => key !== null && pick(String(key))}
      isInvalid={wrong !== null}
    >
      <Label>{label}</Label>
      <Button className="choice">
        <SelectValue>{now ? now.shown : t("models.choose")}</SelectValue>
      </Button>
      <Text slot="description">{help}</Text>
      <FieldError>{wrong}</FieldError>
      <Popover className="popover">
        <ListBox>
          {options.map((one) => (
            <ListBoxItem key={one.id} id={one.id} textValue={one.text}>
              {one.shown}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}
