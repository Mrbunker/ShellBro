import React, { useState } from "react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { ThemeSelect } from "../ui.jsx";
import {
  getPluginSettings,
  savePluginSettings,
} from "../plugins/settings-store.js";

function Field({ theme, field, onChange }) {
  const initial = getPluginSettings(theme)[field.key];
  const [value, setValue] = useState(
    field.type === "json" ? JSON.stringify(initial, null, 2) : initial,
  );
  const [error, setError] = useState("");
  async function change(value) {
    setValue(value);
    try {
      const parsed = field.type === "json" ? JSON.parse(value) : value;
      savePluginSettings(theme, { [field.key]: parsed });
      await onChange(theme, field);
      setError("");
    } catch (error) {
      setError(String(error.message || error));
    }
  }
  const id = `plugin-${theme.id}-${field.key}`;
  return (
    <section className="plugin-field">
      {field.type === "switch" ? (
        <label className="settings-toggle" htmlFor={id}>
          <span>{field.label}</span>
          <Switch
            id={id}
            checked={value}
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
      {field.type === "switch" ? null : field.type === "select" ? (
        <ThemeSelect
          id={id}
          themes={field.options.map((option) => ({
            id: option.value,
            name: option.label,
          }))}
          value={value}
          onChange={change}
          label={field.label}
        />
      ) : field.type === "json" ? (
        <Textarea
          id={id}
          value={value}
          onValueChange={change}
          aria-label={field.label}
          spellCheck={false}
        />
      ) : (
        <Input
          id={id}
          value={value}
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
export default function PluginFields({ theme, onChange }) {
  return theme.settings.map((field) => (
    <Field
      key={`${theme.id}-${field.key}`}
      theme={theme}
      field={field}
      onChange={onChange}
    />
  ));
}
