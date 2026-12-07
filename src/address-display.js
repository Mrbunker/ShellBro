import {
  getPluginSettings,
  savePluginSettings,
} from "./plugins/settings-store.js";

export function loadHideCurrentUrl(theme) {
  return getPluginSettings(theme).hideCurrentUrl === true;
}

export function migrateLegacyAddressDisplay(themes) {
  const legacy = localStorage.getItem("shell-browser.hide-current-url");
  if (legacy === null) return;
  for (const theme of themes.filter((theme) =>
    ["minimal", "wechat"].includes(theme.id),
  )) {
    let saved = {};
    try {
      saved =
        JSON.parse(
          localStorage.getItem(`shell-browser.plugin.${theme.id}.settings`),
        ) || {};
    } catch {}
    if (!Object.hasOwn(saved, "hideCurrentUrl")) {
      savePluginSettings(theme, { hideCurrentUrl: legacy === "true" });
    }
  }
}

export function displayAddress(url, hidden) {
  return hidden ? "" : url;
}
