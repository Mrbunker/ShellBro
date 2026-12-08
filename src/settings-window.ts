import { initializeConfiguration, flushConfiguration } from "./config-store.ts";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { initializeAppearance, applyAppearance } from "./appearance.ts";
import { createSettings } from "./settings/index.tsx";
import { createSettingsChannel } from "./host/settings-channel.ts";
import type {
  SettingsActions,
  SettingsResponse,
  SettingsState,
} from "./host/settings-channel.ts";
import {
  getTheme,
  refreshPlugins,
  themes,
  activateThemeStyles,
} from "./plugins/registry.ts";
import { createBookmarksService } from "./bookmarks.ts";
import { createSiteSettingsService } from "./site-settings.ts";
import { errorMessage } from "./errors.ts";
import { getPluginSettings } from "./plugins/settings-store.ts";
import "./style.css";

await initializeConfiguration();
initializeAppearance();
const pending = new Map<
  string,
  {
    resolve: () => void;
    reject: (error: Error) => void;
    timeout: ReturnType<typeof setTimeout>;
  }
>();
let state: SettingsState;
let panel: ReturnType<typeof createSettings> | undefined;
let currentCategory =
  new URLSearchParams(location.search).get("category") || "general";
let appliedAppearance: string | undefined;
function reportError(error: unknown) {
  const element = document.querySelector<HTMLElement>(
    "#settings-window-error",
  )!;
  element.textContent = errorMessage(error);
  element.hidden = false;
}
let configurationFailed = false;
window.addEventListener("configuration-error", (event) => {
  configurationFailed = true;
  reportError((event as CustomEvent).detail);
});
window.addEventListener("configuration-loaded", () => {
  if (!configurationFailed) return;
  configurationFailed = false;
  document.querySelector<HTMLElement>("#settings-window-error")!.hidden = true;
});
const channel = await createSettingsChannel("settings", (message) => {
  const response = message as SettingsResponse;
  if (response.state) {
    const bookmarksChanged =
      state?.bookmarkRevision !== response.state.bookmarkRevision;
    state = response.state;
    activateThemeStyles(state.themeId);
    applyAppearance(state.appearance);
    if (isTauri() && appliedAppearance !== state.appearance) {
      appliedAppearance = state.appearance;
      void getCurrentWindow()
        .setTheme(state.appearance === "system" ? null : state.appearance)
        .catch(reportError);
    }
    panel?.sync();
    if (bookmarksChanged) panel?.bookmarksChanged();
  }
  if (response.category) {
    currentCategory = response.category;
    panel?.open(currentCategory);
  }
  if (!response.id) return;
  const request = pending.get(response.id);
  if (!request) return;
  pending.delete(response.id);
  clearTimeout(request.timeout);
  if (response.error) request.reject(new Error(response.error));
  else request.resolve();
});
async function change<K extends keyof SettingsActions>(
  action: K,
  payload: SettingsActions[K],
) {
  await flushConfiguration();
  const id = crypto.randomUUID();
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error("主窗口未响应，请重新打开设置窗口"));
    }, 10000);
    pending.set(id, { resolve, reject, timeout });
    void channel
      .send({
        id,
        action,
        payload,
      } as import("./host/settings-channel.ts").SettingsRequest)
      .catch((error) => {
        clearTimeout(timeout);
        pending.delete(id);
        reject(error);
      });
  });
}
window.addEventListener(
  "pagehide",
  () => {
    channel.close();
    pending.forEach((request) => clearTimeout(request.timeout));
  },
  { once: true },
);

window.addEventListener("storage", (event) => {
  if (event.key?.startsWith("shell-browser.")) panel?.sync();
});

try {
  await refreshPlugins();
  await change("snapshot", undefined);
  panel = createSettings({
    themes,
    getTheme: () => getTheme(state.themeId),
    getHideCurrentUrl: () => state.hideCurrentUrl,
    onHideCurrentUrl: (hidden) => change("hideCurrentUrl", hidden),
    getAppearance: () => state.appearance,
    getUserAgent: () => state.userAgent,
    getCustomUserAgent: () => state.customUserAgent,
    getOpenMode: () => state.openMode,
    getCurrentUrl: () => state.currentUrl,
    onAppearance: (value) => change("appearance", value),
    onTheme: (id) => change("theme", id).catch(reportError),
    onUserAgent: (mode, custom = "") => change("userAgent", { mode, custom }),
    onOpenMode: (mode) => change("openMode", mode),
    onAvatar: (value) => change("avatar", value),
    onMessages: (theme, value) =>
      change("messages", { themeId: theme.id, value }),
    onPluginsChange: () => change("plugins", undefined),
    onPluginSettings: (theme, field) =>
      change("pluginSettings", {
        themeId: theme.id,
        key: field.key,
        value: getPluginSettings(theme)[field.key],
      }),
    onSiteSettingsChange: () => change("siteSettings", undefined),
    onBookmarksChanged: () => change("bookmarksChanged", undefined),
    onBookmarkNavigate: (url) => change("bookmarkNavigate", url),
    siteSettings: createSiteSettingsService(),
    bookmarks: createBookmarksService(() =>
      state.currentUrl
        ? { url: state.currentUrl, title: new URL(state.currentUrl).hostname }
        : null,
    ),
  });
  panel.open(currentCategory);
} catch (error) {
  reportError(error);
}
