import { configurationStorage } from "./config-store.ts";
const KEY = "shell-browser.hide-current-url";

export function loadHideCurrentUrl() {
  return configurationStorage.getItem(KEY) === "true";
}

export function saveHideCurrentUrl(hidden: boolean) {
  configurationStorage.setItem(KEY, String(hidden));
}

export function migrateLegacyAddressDisplay(themeId: string) {
  if (configurationStorage.getItem(KEY) !== null) return;
  let hidden = false;
  try {
    const saved: unknown = JSON.parse(
      configurationStorage.getItem(
        `shell-browser.plugin.${themeId}.settings`,
      ) ?? "null",
    );
    if (
      saved &&
      typeof saved === "object" &&
      "hideCurrentUrl" in saved &&
      typeof saved.hideCurrentUrl === "boolean"
    ) {
      hidden = saved.hideCurrentUrl;
    }
  } catch {
    // Malformed theme preferences keep the default visibility.
  }
  saveHideCurrentUrl(hidden);
}

export function displayAddress(url: string, hidden: boolean) {
  return hidden ? "" : url;
}
