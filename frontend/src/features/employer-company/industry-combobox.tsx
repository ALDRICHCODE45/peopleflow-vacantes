"use client";

import * as React from "react";
import { cn } from "cn";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";
import { ignoreEscapeClear } from "@/features/geo/escape-clear";
import type { Industry } from "./api/company-client";

/** Invented (P4/S4): shown when the typed text matches no industry. */
export const industryNoMatch = (text: string) => `Ninguna industria coincide con «${text.trim()}».`;

export type IndustryComboboxProps = {
  id: string;
  /** GET /industries, already in server order (sort_order, «Otro» last): never re-sorted here. */
  industries: readonly Industry[];
  /** Selected industry id; "" means none. */
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  describedBy?: string;
  placeholder?: string;
  inputRef?: React.Ref<HTMLInputElement>;
  /** Classes for the field box (InputGroup); reach the text input with `[&_input]:…`. */
  className?: string;
};

/**
 * Searchable industry picker: the design-system Combobox (simple composition,
 * like LocationField/LanguageField). Typing only filters — Base UI's collator
 * filter ignores accents and case — and never creates an option; text left
 * without choosing is restored to the selection on blur.
 */
export function IndustryCombobox({ id, industries, value, onChange, disabled, invalid, required, describedBy, placeholder, inputRef, className }: IndustryComboboxProps) {
  const selected = industries.find((item) => item.id === value) ?? null;
  const shown = selected?.label_es ?? "";
  const [text, setText] = React.useState(shown);
  React.useEffect(() => { setText(shown); }, [shown]);
  const [open, setOpen] = React.useState(false);

  return (
    <Combobox items={industries as Industry[]} value={selected}
      itemToStringLabel={(item: Industry) => item.label_es} itemToStringValue={(item: Industry) => item.id} isItemEqualToValue={(a: Industry, b: Industry) => a.id === b.id}
      inputValue={text} onInputValueChange={ignoreEscapeClear(setText)} open={open} onOpenChange={setOpen}
      disabled={disabled} autoHighlight
      onValueChange={(item: Industry | null) => { if (item) onChange(item.id); }}>
      <ComboboxInput ref={inputRef} id={id} placeholder={placeholder} disabled={disabled}
        triggerLabel="Mostrar industrias"
        aria-required={required || undefined} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        onFocus={(event) => event.currentTarget.select()} onBlur={() => setText(shown)}
        onKeyDown={(event) => { if (event.key === "Enter" && !open) { event.preventDefault(); setOpen(true); } }}
        className={cn("w-full", className)} />
      <ComboboxContent>
        <ComboboxEmpty>{industryNoMatch(text)}</ComboboxEmpty>
        <ComboboxList>{(item: Industry) => <ComboboxItem key={item.id} value={item} className="min-h-11 text-[15px] md:min-h-9 md:text-sm">{item.label_es}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
