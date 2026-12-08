import { initializeConfiguration } from "./config-store.ts";
import { requireElement } from "./dom.ts";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { initializeAppearance } from "./appearance.ts";
import {
  getTheme,
  refreshPlugins,
  activateThemeStyles,
} from "./plugins/registry.ts";
import { applyMessageGap, loadPreferences } from "./preferences.ts";
import { refreshTimes } from "./time.ts";
import { startBackgroundRefresh } from "./host/background-refresh.ts";
import { updateSelfAvatarElements } from "./self-avatar.ts";
import { messageKey } from "./chat-messages.ts";
import { createThemeContext } from "./plugins/sdk.ts";
import "./style.css";

await initializeConfiguration(true);
const stopAppearance = initializeAppearance();
await refreshPlugins();
const theme = getTheme(
  new URLSearchParams(location.search).get("theme") || "wechat",
);
activateThemeStyles(theme.id);
document.body.classList.add("start-page");
document.body.dataset.theme = theme.id;
let themeCleanup: (() => void) | void;
function renderConversation() {
  themeCleanup?.();
  const root = requireElement(document, "#conversation");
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
    stopAppearance();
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
  await listen<number>("message-gap", ({ payload }) =>
    applyMessageGap(payload),
  );
  await listen<string | null>("self-avatar", ({ payload }) =>
    updateSelfAvatarElements(
      document,
      payload || createThemeContext(theme).avatar,
    ),
  );
}
