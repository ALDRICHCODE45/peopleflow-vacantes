import { Plus } from "lucide-react";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { add, canAdd, validate, type SubstatesEditorState } from "@/features/jobs/drafts/pipeline/substates-model";
import { nameError } from "./row";

/** Why this name cannot be one more, if it cannot. */
export function customProblem(state: SubstatesEditorState, name: string) {
  const candidate = add(state, name);
  const entry = candidate.entries.at(-1);
  return !canAdd(state) ? `Llegaste al máximo de ${state.limits.maxSubstates} subestados.`
    : nameError(entry ? validate(candidate).errors[entry.key] : undefined, state.limits.nameMaxLength);
}

/** The name lives in the sheet: saving takes it too, whether or not it was added first. */
export function CustomSubstateInput({ state, name, attempted, disabled, onName, onAdd }: {
  state: SubstatesEditorState; name: string; attempted: boolean; disabled: boolean; onName: (name: string) => void; onAdd: () => void;
}) {
  const error = attempted ? customProblem(state, name) : undefined;
  return <FieldGroup><Field data-invalid={!!error} data-disabled={disabled}>
    <FieldLabel htmlFor="custom-substate">O crea un subestado personalizado</FieldLabel>
    <InputGroup className="min-h-10">
      <InputGroupInput id="custom-substate" className="min-h-10" placeholder="Ej. Entrevista técnica" value={name} disabled={disabled}
        aria-invalid={!!error} aria-describedby={`custom-substate-help${error ? " custom-substate-error" : ""}`}
        onChange={event => onName(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onAdd(); } }} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-sm" className="size-10" aria-label="Agregar subestado" disabled={disabled} onClick={onAdd}><Plus aria-hidden="true" /></InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
    <FieldDescription id="custom-substate-help">Hasta {state.limits.nameMaxLength} caracteres. Presiona Enter para agregar.</FieldDescription>
    {error && <FieldError id="custom-substate-error">{error}</FieldError>}
  </Field></FieldGroup>;
}
