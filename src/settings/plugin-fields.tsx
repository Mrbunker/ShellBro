import type { Theme, PluginSetting } from "../types.ts";
interface PluginFieldsProps {
  theme: Theme;
  onChange: (theme: Theme, field: PluginSetting) => Promise<void>;
}
import { errorMessage } from "../errors.ts";
import { useState } from "react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { RadioChoices, ThemeSelect } from "../ui.tsx";
import ThemeColorChoices from "./theme-color-choices.tsx";
import {
  getPluginSettings,
  savePluginSettings,
} from "../plugins/settings-store.ts";

function Field({
  theme,
  field,
  onChange,
}: PluginFieldsProps & { field: PluginSetting }) {
  const initial = getPluginSettings(theme)[field.key];
  const [value, setValue] = useState(
    field.type === "json"
      ? JSON.stringify(initial, null, 2)
      : field.type === "switch"
        ? initial === true
        : String(initial ?? ""),
  );
  const [error, setError] = useState("");
  async function change(value: string | boolean) {
    setValue(value);
    try {
      const parsed = field.type === "json" ? JSON.parse(String(value)) : value;
      savePluginSettings(theme, { [field.key]: parsed });
      await onChange(theme, field);
      setError("");
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  const id = `plugin-${theme.id}-${field.key}`;
  const options = field.options ?? [];
  const swatches = options.flatMap(({ value, label, swatch }) =>
    swatch ? [{ value, label, ...swatch }] : [],
  );
  return (
    <section className="plugin-field">
      {field.type === "switch" ? (
        <label className="settings-toggle" htmlFor={id}>
          <span>{field.label}</span>
          <Switch
            id={id}
            checked={value === true}
            onCheckedChange={change}
            aria-label={field.label}
          >
            <SwitchThumb />
          </Switch>
        </label>
      ) : (
        <h2>
          <label htmlFor={id}>{field.label}</label>
        </h2>
      )}
      {field.description && <p>{field.description}</p>}
      {field.type === "switch" ? null : field.type === "select" &&
        swatches.length > 0 &&
        swatches.length === options.length ? (
        <ThemeColorChoices
          id={id}
          label={field.label}
          options={swatches}
          value={String(value)}
          onChange={change}
          mode={getPluginSettings(theme).colorMode}
        />
      ) : field.type === "select" &&
        ["colorMode", "conversationAlignment"].includes(field.key) ? (
        <RadioChoices
          id={id}
          label={field.label}
          options={options}
          value={String(value)}
          onChange={change}
        />
      ) : field.type === "select" ? (
        <ThemeSelect
          id={id}
          themes={options.map((option) => ({
            id: option.value,
            name: option.label,
          }))}
          value={String(value)}
          onChange={change}
          label={field.label}
        />
      ) : field.type === "json" ? (
        <Textarea
          id={id}
          value={String(value)}
          onValueChange={change}
          aria-label={field.label}
          spellCheck={false}
        />
      ) : (
        <Input
          id={id}
          value={String(value)}
          onValueChange={change}
          aria-label={field.label}
        />
      )}
      {error && (
        <div role="alert" className="settings-error">
          {error}
        </div>
      )}
    </section>
  );
}
export default function PluginFields({ theme, onChange }: PluginFieldsProps) {
  return theme.settings.map((field) => (
    <Field
      key={`${theme.id}-${field.key}`}
      theme={theme}
      field={field}
      onChange={onChange}
    />
  ));
}
