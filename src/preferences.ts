import { configurationStorage } from "./config-store.ts";
const KEY = "shell-browser.preferences";
export const defaults = { contactsWidth: 240, panelGap: 0, messageGap: 16 };
const limits = {
  contactsWidth: [220, 420],
  panelGap: [0, 24],
  messageGap: [10, 36],
};

export function normalizePreferences(
  value: Partial<Record<keyof typeof defaults, unknown>> = {},
): typeof defaults {
  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const name = key as keyof typeof defaults;
      const number = Number(value[name]);
      const [min, max] = limits[name];
      return [
        key,
        Number.isFinite(number)
          ? Math.round(Math.min(max, Math.max(min, number)))
          : fallback,
      ];
    }),
  ) as typeof defaults;
}

export function loadPreferences() {
  try {
    const saved = JSON.parse(configurationStorage.getItem(KEY) ?? "null") || {};
    if (!saved.layoutVersion) {
      if (saved.contactsWidth === 264)
        saved.contactsWidth = defaults.contactsWidth;
      if (saved.messageGap === 18) saved.messageGap = defaults.messageGap;
    }
    return normalizePreferences(saved);
  } catch {
    return { ...defaults };
  }
}

export function savePreferences(
  value: Partial<Record<keyof typeof defaults, unknown>>,
) {
  const preferences = normalizePreferences(value);
  configurationStorage.setItem(
    KEY,
    JSON.stringify({ ...preferences, layoutVersion: 2 }),
  );
  return preferences;
}

export function applyMessageGap(value: number) {
  document.documentElement.style.setProperty(
    "--message-gap",
    `${normalizePreferences({ messageGap: value }).messageGap}px`,
  );
}
