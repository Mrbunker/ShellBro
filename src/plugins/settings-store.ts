import { configurationStorage } from "../config-store.ts";
import type { PluginSettingsOwner } from "../types.ts";
export function getPluginSettings(
  theme: PluginSettingsOwner,
): Record<string, unknown> {
  let saved: Record<string, unknown> = {};
  try {
    saved =
      JSON.parse(
        configurationStorage.getItem(
          `shell-browser.plugin.${theme.id}.settings`,
        ) ?? "null",
      ) || {};
  } catch {}
  return Object.fromEntries(
    (theme.settings || []).map((field) => [
      field.key,
      field.type === "switch"
        ? typeof saved[field.key] === "boolean"
          ? saved[field.key]
          : (field.default ?? false)
        : (saved[field.key] ??
          field.default ??
          (field.type === "json" ? {} : "")),
    ]),
  );
}

export function savePluginSettings(
  theme: PluginSettingsOwner,
  value: Record<string, unknown>,
) {
  const current = { ...getPluginSettings(theme), ...value };
  configurationStorage.setItem(
    `shell-browser.plugin.${theme.id}.settings`,
    JSON.stringify(current),
  );
  return current;
}
