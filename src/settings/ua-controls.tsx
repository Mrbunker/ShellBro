import type { Awaitable, UserAgentMode } from "../types.ts";
interface UAControlsProps<T extends UserAgentMode | "inherit"> {
  mode: T;
  custom: string;
  onModeChange: (mode: T) => Awaitable;
  onCustomChange: (value: string) => void;
  includeInherit?: boolean;
  disabled?: boolean;
  id: string;
  label?: string;
  showLabel?: boolean;
}
import { Textarea } from "@ui-sdk/react/textarea";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { RadioChoices } from "../ui.tsx";
export const UA_LABELS = {
  inherit: "跟随通用",
  desktop: "桌面端",
  mobile: "移动端",
  custom: "自定义",
};
export default function UAControls<T extends UserAgentMode | "inherit">({
  mode,
  custom,
  onModeChange,
  onCustomChange,
  includeInherit = false,
  disabled = false,
  id,
  label = "User-Agent",
  showLabel = false,
}: UAControlsProps<T>) {
  const values: (UserAgentMode | "inherit")[] = includeInherit
    ? ["inherit", "desktop", "mobile", "custom"]
    : ["desktop", "mobile", "custom"];
  return (
    <div className="ua-controls">
      <Field className="ua-mode-field" disabled={disabled}>
        {showLabel && <FieldLabel>{label}</FieldLabel>}
        <RadioChoices
          id={id}
          label={label}
          value={mode}
          options={values.map((value) => ({ value, label: UA_LABELS[value] }))}
          onChange={(value) => onModeChange(value as T)}
          disabled={disabled}
        />
      </Field>
      {mode === "custom" && (
        <Field className="ua-custom-field" disabled={disabled}>
          <FieldLabel>自定义 UA</FieldLabel>
          <Textarea
            aria-label="自定义 UA"
            className="custom-ua-input"
            value={custom}
            onValueChange={onCustomChange}
            disabled={disabled}
            spellCheck={false}
          />
        </Field>
      )}
    </div>
  );
}
