import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  getTheme,
  refreshPlugins,
  activateThemeStyles,
} from "./plugins/registry.js";
import { applyMessageGap, loadPreferences } from "./preferences.js";
import { refreshTimes } from "./time.js";
import { startBackgroundRefresh } from "./host/background-refresh.js";
import { updateSelfAvatarElements } from "./self-avatar.js";
import { messageKey } from "./chat-messages.js";
import { createThemeContext } from "./plugins/sdk.js";
import "./style.css";

await refreshPlugins();
const theme = getTheme(
  new URLSearchParams(location.search).get("theme") || "wechat",
);
activateThemeStyles(theme.id);
document.body.classList.add("start-page");
document.body.dataset.theme = theme.id;
let themeCleanup;
function renderConversation() {
  themeCleanup?.();
  const root = document.querySelector("#conversation");
  root.innerHTML = theme.renderStart(createThemeContext(theme));
  themeCleanup = theme.mountStart?.({
    root,
    context: createThemeContext(theme),
  });
  applyMessageGap(loadPreferences().messageGap);
  refreshTimes();
}
renderConversation();
const stopRefresh = startBackgroundRefresh(() => refreshTimes());
window.addEventListener(
  "pagehide",
  () => {
    themeCleanup?.();
    stopRefresh();
  },
  { once: true },
);
window.addEventListener("storage", (event) => {
  if (event.key === messageKey(theme) && theme.features?.includes("messages")) {
    renderConversation();
  }
  if (event.key === "shell-browser.preferences")
    applyMessageGap(loadPreferences().messageGap);
  if (event.key === `shell-browser.plugin.${theme.id}.settings`) {
    renderConversation();
  }
  if (event.key === "shell-browser.self-avatar")
    updateSelfAvatarElements(document, createThemeContext(theme).avatar);
});
if (isTauri()) {
  await listen("message-gap", ({ payload }) => applyMessageGap(payload));
  await listen("self-avatar", ({ payload }) =>
    updateSelfAvatarElements(
      document,
      payload || createThemeContext(theme).avatar,
    ),
  );
}
