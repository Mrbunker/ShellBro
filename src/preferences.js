const KEY = "shell-browser.preferences";
export const defaults = { contactsWidth: 240, panelGap: 0, messageGap: 16 };
const limits = {
  contactsWidth: [220, 420],
  panelGap: [0, 24],
  messageGap: [10, 36],
};

export function normalizePreferences(value = {}) {
  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const number = Number(value[key]);
      const [min, max] = limits[key];
      return [
        key,
        Number.isFinite(number)
          ? Math.round(Math.min(max, Math.max(min, number)))
          : fallback,
      ];
    }),
  );
}

export function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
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

export function savePreferences(value) {
  const preferences = normalizePreferences(value);
  localStorage.setItem(
    KEY,
    JSON.stringify({ ...preferences, layoutVersion: 2 }),
  );
  return preferences;
}

export function applyMessageGap(value) {
  document.documentElement.style.setProperty(
    "--message-gap",
    `${normalizePreferences({ messageGap: value }).messageGap}px`,
  );
}
