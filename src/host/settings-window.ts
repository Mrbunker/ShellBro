import { flushConfiguration } from "../config-store.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getTheme, refreshPlugins } from "../plugins/registry.ts";
import { errorMessage } from "../errors.ts";
import { savePluginSettings } from "../plugins/settings-store.ts";
import type { SettingsOptions } from "../settings/index.tsx";
import { createSettingsChannel } from "./settings-channel.ts";
import type { SettingsRequest, SettingsState } from "./settings-channel.ts";

export function createSettingsWindow(options: SettingsOptions) {
  let popup: Window | null = null;
  let requestedCategory = "general";
  let bookmarkRevision = 0;
  const snapshot = (): SettingsState => ({
    hideCurrentUrl: options.getHideCurrentUrl(),
    bookmarkRevision,
    themeId: options.getTheme().id,
    appearance: options.getAppearance(),
    userAgent: options.getUserAgent(),
    customUserAgent: options.getCustomUserAgent(),
    openMode: options.getOpenMode(),
    currentUrl: options.getCurrentUrl(),
  });
  async function perform(request: SettingsRequest) {
    switch (request.action) {
      case "snapshot":
        break;
      case "theme":
        await options.onTheme(request.payload);
        break;
      case "hideCurrentUrl":
        await options.onHideCurrentUrl(request.payload);
        break;
      case "appearance":
        await options.onAppearance(request.payload);
        break;
      case "userAgent":
        await options.onUserAgent(request.payload.mode, request.payload.custom);
        break;
      case "openMode":
        await options.onOpenMode(request.payload);
        break;
      case "avatar":
        await options.onAvatar(request.payload);
        break;
      case "messages":
        await options.onMessages(
          getTheme(request.payload.themeId),
          request.payload.value,
        );
        break;
      case "plugins":
        await refreshPlugins();
        await options.onPluginsChange();
        break;
      case "pluginSettings": {
        const theme = getTheme(request.payload.themeId);
        const field = theme.settings.find(
          (item) => item.key === request.payload.key,
        );
        if (!field) throw new Error("设置项不存在");
        savePluginSettings(theme, { [field.key]: request.payload.value });
        await options.onPluginSettings(theme, field);
        break;
      }
      case "siteSettings":
        await options.onSiteSettingsChange();
        break;
      case "bookmarksChanged":
        await options.onBookmarksChanged();
        break;
      case "bookmarkNavigate":
        await options.onBookmarkNavigate(request.payload);
        break;
    }
  }
  const ready = createSettingsChannel("shell", (message) => {
    const request = message as SettingsRequest;
    void (async () => {
      const channel = await ready;
      try {
        await perform(request);
        await flushConfiguration();
        await channel.send({
          id: request.id,
          state: snapshot(),
          ...(request.action === "snapshot"
            ? { category: requestedCategory }
            : {}),
        });
      } catch (error) {
        await channel.send({ id: request.id, error: errorMessage(error) });
      }
    })().catch(console.error);
  });
  function sync() {
    void ready
      .then((channel) => channel.send({ state: snapshot() }))
      .catch(console.error);
  }
  window.addEventListener(
    "pagehide",
    () => {
      popup?.close();
      void ready.then((channel) => channel.close());
    },
    { once: true },
  );
  return {
    sync,
    bookmarksChanged() {
      bookmarkRevision++;
      sync();
    },
    close() {
      if (isTauri()) void invoke("close_settings").catch(console.error);
      else popup?.close();
    },
    async open(category = "general") {
      requestedCategory = category;
      if (!isTauri()) {
        if (!popup || popup.closed) {
          const url = new URL("./settings.html", location.href);
          url.searchParams.set("category", category);
          popup = window.open(
            url,
            "shellbro-settings",
            "width=760,height=620,resizable=yes",
          );
          if (!popup) throw new Error("请允许打开设置窗口");
        } else popup.focus();
      }
      const channel = await ready;
      if (isTauri()) await invoke("show_settings", { category });
      await channel.send({ state: snapshot(), category });
    },
  };
}
