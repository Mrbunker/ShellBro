import type { CSSProperties } from "react";
import { RadioGroup, Radio } from "@ui-sdk/react/radio";

export default function ThemeColorChoices({
  id,
  label,
  options,
  value,
  onChange,
  mode,
}: {
  id: string;
  label: string;
  options: { value: string; label: string; light: string; dark: string }[];
  value: string;
  onChange: (value: string) => void;
  mode: unknown;
}) {
  return (
    <RadioGroup
      id={id}
      className="theme-color-choices"
      aria-label={label}
      value={value}
      data-color-mode={mode === "light" || mode === "dark" ? mode : "system"}
      onValueChange={(value) => {
        if (value) onChange(value);
      }}
    >
      {options.map((theme) => (
        <label className="theme-color-choice" key={theme.value}>
          <Radio
            value={theme.value}
            aria-label={theme.label}
            className="theme-color-radio"
            style={
              {
                "--swatch-light": theme.light,
                "--swatch-dark": theme.dark,
              } as CSSProperties
            }
          />
          <span>{theme.label}</span>
        </label>
      ))}
    </RadioGroup>
  );
}
