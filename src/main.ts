import { siteRuleForUserAgent } from "./site-rules.ts";
import { initializeConfiguration, flushConfiguration } from "./config-store.ts";
import { configurationStorage } from "./config-store.ts";
import type {
  UserAgentMode,
  OpenMode,
  Theme,
  Conversation,
  BrowserAction,
  ActionOptions,
  FindResult,
} from "./types.ts";
import { requireElement } from "./dom.ts";
import { recordPreviewVisit } from "./history.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  initializeAppearance,
  loadAppearance,
  saveAppearance,
} from "./appearance.ts";
import type { Appearance } from "./appearance.ts";
import {
  getTheme,
  themes,
  refreshPlugins,
  activateThemeStyles,
} from "./plugins/registry.ts";
import { initializeTimeline, refreshTimes } from "./time.ts";
import { createSettingsWindow } from "./host/settings-window.ts";
import { saveSelfAvatar, updateSelfAvatarElements } from "./self-avatar.ts";
import { mountControls } from "./ui.tsx";
import {
  saveConversation,
  messageKey,
  validateConversation,
  getConversation,
  selectConversation,
} from "./chat-messages.ts";
import { createThemeContext } from "./plugins/sdk.ts";
import { validateShell } from "./plugins/manifest.ts";
import { createBrowserError } from "./host/browser-error.ts";
import { createBrowserView } from "./host/browser-view.ts";
import { startBackgroundRefresh } from "./host/background-refresh.ts";
import {
  loadUserAgent,
  saveUserAgent,
  mobileUserAgent,
  loadCustomUserAgent,
  saveCustomUserAgent,
  validateCustomUserAgent,
} from "./user-agent.ts";
import { createBrowserTools } from "./browser-tools.tsx";
import { browserShortcut } from "./shortcuts.ts";
import { loadOpenMode, saveOpenMode } from "./url-opening.ts";
import { createBookmarksService } from "./bookmarks.ts";
import { createBookmarkTools } from "./bookmark-tools.tsx";
import {
  loadHideCurrentUrl,
  saveHideCurrentUrl,
  migrateLegacyAddressDisplay,
  displayAddress,
} from "./address-display.ts";
import { authorizeAvatarSources } from "./avatar-source.ts";
import {
  createSiteSettingsService,
  readSiteRules,
  siteStyleScript,
} from "./site-settings.ts";
import "./style.css";

const native = isTauri();
await initializeConfiguration();
initializeAppearance();
if (native) {
  const mode = loadAppearance();
  await getCurrentWindow().setTheme(mode === "system" ? null : mode);
}
const app = requireElement(document, "#app");
const uaConfiguration = native
  ? await invoke<{ mode: UserAgentMode; customAgent: string }>(
      "get_browser_ua_config",
    )
  : { mode: loadUserAgent(), customAgent: loadCustomUserAgent() };
let userAgentMode = uaConfiguration.mode;
let customUserAgent = uaConfiguration.customAgent || "";
saveUserAgent(userAgentMode);
saveCustomUserAgent(customUserAgent);
let openMode = native
  ? await invoke<OpenMode>("get_open_mode")
  : loadOpenMode();
saveOpenMode(openMode);
let hasView = true;
let previewZoom = 1;
const closedPreview: string[] = [];
await refreshPlugins();
if (native) {
  for (const theme of themes) {
    const settingsKey = `shell-browser.plugin.${theme.id}.settings`;
    if (configurationStorage.getItem(settingsKey) === null)
      configurationStorage.setItem(settingsKey, "{}");
    if (
      theme.features.includes("messages") &&
      configurationStorage.getItem(messageKey(theme)) === null
    )
      configurationStorage.setItem(
        messageKey(theme),
        JSON.stringify(
          getConversation(messageKey(theme), theme.defaultConversation),
        ),
      );
  }
  await flushConfiguration();
}
let activeTheme = getTheme(configurationStorage.getItem("shell-browser.theme"));
migrateLegacyAddressDisplay(activeTheme.id);
let currentUrl = "";
let showingStart = true;
let observer: ResizeObserver | undefined;
let controls: ReturnType<typeof mountControls> | undefined;
let themeCleanup: (() => void) | void;
let preview: HTMLIFrameElement | undefined;
let renderController: AbortController | undefined;
const { setOverlay, scheduleBounds } = createBrowserView(
  app,
  reportError,
  (kind) => browserError.clear(kind),
);
const browserError = createBrowserError(app, setOverlay);
initializeTimeline();
if (!native) document.body.classList.add("preview");

function reportError(error: unknown, kind = "browser") {
  console.error(error);
  browserError.show(error, kind);
}

const browserTools = createBrowserTools({
  action: (action, extra = {}) =>
    performAction(action, extra).catch(reportError),
  scheduleBounds,
});

const bookmarks = createBookmarksService(() =>
  hasView && !showingStart && !localHistory(currentUrl)
    ? { url: currentUrl, title: new URL(currentUrl).hostname }
    : null,
);
const bookmarkTools = createBookmarkTools({
  service: bookmarks,
  overlay: setOverlay,
  navigate: navigateAddress,
  action: handleShortcut,
  manage: () => settings.open("bookmarks"),
  onChanged: () => settings.bookmarksChanged(),
  openPanel: () => openBookmarks(),
});
async function bookmarksChanged() {
  settings.bookmarksChanged();
  await bookmarkTools.refresh();
}
async function openBookmarks(anchor?: HTMLElement) {
  anchor ||=
    app.querySelector<HTMLElement>('[data-ui="bookmarks-button"] button') ||
    app.querySelector<HTMLElement>("#open-settings") ||
    undefined;
  if (native) {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    await invoke("show_bookmarks_menu", { x: rect.left, y: rect.top });
  } else await bookmarkTools.toggle(anchor);
}
async function openBrowserMenu(event: React.MouseEvent<HTMLElement>) {
  const anchor = event.currentTarget;
  if (native) {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    await invoke("show_browser_menu", { x: rect.left, y: rect.bottom + 6 });
  } else bookmarkTools.openMenu(anchor);
}

function localStart(url: string) {
  const page = new URL(url);
  const start = new URL("./start.html", location.href);
  return page.origin === start.origin && page.pathname === start.pathname;
}
function localHistory(url: string) {
  if (!url) return false;
  const page = new URL(url);
  const history = new URL("./history.html", location.href);
  return page.origin === history.origin && page.pathname === history.pathname;
}
async function performAction(action: BrowserAction, extra: ActionOptions = {}) {
  if (native) {
    await invoke("browser_action", { request: { action, ...extra } });
    return;
  }
  if (action === "close") {
    if (!hasView || showingStart) {
      window.close();
      return;
    }
    if (hasView) {
      closedPreview.push(currentUrl);
      preview?.remove();
      hasView = false;
      currentUrl = "";
      controls?.setAddress("");
      browserTools.setExists(false);
      void browserError.clear().catch(console.error);
    }
    return;
  }
  if (action === "reopen") {
    if (!closedPreview.length) return;
    const address = closedPreview.pop()!;
    hasView = true;
    browserTools.setExists(true);
    render();
    if (localHistory(address)) await showHistory();
    else await navigateAddress(address);
    return;
  }
  if (!hasView) return;
  if (action === "focus-page") {
    preview?.focus();
    return;
  }
  if (action === "focus-shell") return;
  const page = preview?.contentWindow;
  if (!preview || !page) return;
  if (action === "reload" || action === "force-reload") {
    preview.setAttribute("src", preview.src);
    await browserError.clear();
    return;
  }
  try {
    if (action === "back") page.history.back();
    if (action === "forward") page.history.forward();
    if (action === "back" || action === "forward") await browserError.clear();
    if (action === "top" || action === "bottom")
      page.scrollTo(
        0,
        action === "top"
          ? 0
          : (page.document.scrollingElement?.scrollHeight ?? 0),
      );
    if (action === "find") {
      const found = page.find(
        extra.query ?? "",
        false,
        !!extra.backwards,
        true,
      );
      browserTools.onFindResult({
        query: extra.query ?? "",
        requestId: extra.requestId ?? 0,
        found,
      });
    }
    if (action.startsWith("zoom-")) {
      previewZoom =
        action === "zoom-reset"
          ? 1
          : Math.max(
              0.25,
              Math.min(5, previewZoom + (action === "zoom-in" ? 0.1 : -0.1)),
            );
      page.document.documentElement.style.zoom = String(previewZoom);
    }
  } catch (error) {
    reportError("此操作请在桌面应用的原生网页中使用");
  }
}
async function handleShortcut(action: BrowserAction) {
  if (action === "ua-desktop" || action === "ua-mobile") {
    const mode = action === "ua-mobile" ? "mobile" : "desktop";
    if (!currentUrl || showingStart || localHistory(currentUrl)) {
      await updateUserAgent(mode);
    } else {
      const rules = await siteSettings.list();
      const rule = siteRuleForUserAgent(rules, currentUrl, mode);
      await siteSettings.save(rule, rule.domain);
      applyPreviewSiteSettings();
      settings.sync();
    }
    return;
  }
  if (action === "bookmark-add") return bookmarkTools.addCurrent();
  if (action === "bookmarks") return openBookmarks();
  if (action === "bookmarks-manage") return settings.open("bookmarks");
  if (action === "focus-address") {
    if (native) await performAction("focus-shell");
    const address = app.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "#address",
    );
    address?.focus();
    address?.select();
    return;
  }
  if (action === "history") {
    await showHistory();
    return;
  }
  if (action === "find") {
    if (native) await performAction("focus-shell");
    browserTools.openFind();
    return;
  }
  if (action === "find-next" || action === "find-previous") {
    browserTools.openFind();
    browserTools.findNext(action === "find-previous");
    return;
  }
  if ((action === "top" || action === "bottom") && document.hasFocus()) {
    const field = document.activeElement;
    if (
      field &&
      (field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement) &&
      typeof field.selectionStart === "number"
    ) {
      const position = action === "top" ? 0 : field.value.length;
      field.setSelectionRange(position, position);
      return;
    }
  }
  await performAction(action);
}
async function updateOpenMode(mode: OpenMode) {
  if (native) await invoke("set_open_mode", { mode });
  saveOpenMode(mode);
  openMode = mode;
  settings.sync();
}
async function navigateAddress(address: string) {
  const submitted = address.trim();
  if (!submitted) {
    await showStart();
    showingStart = true;
    currentUrl = "";
  } else {
    let url;
    if (native) {
      const result = await invoke<{ external: boolean; url: string }>(
        "navigate",
        { address: submitted },
      );
      if (result.external) {
        await browserError.clear();
        controls?.setAddress(
          displayAddress(
            localHistory(currentUrl) ? "" : currentUrl,
            loadHideCurrentUrl(),
          ),
        );
        return;
      }
      url = result.url;
    } else {
      const parsed = new URL(
        submitted.includes("://") ? submitted : `https://${submitted}`,
      );
      if (!["http:", "https:"].includes(parsed.protocol))
        throw new Error("请输入 http 或 https 网址");
      url = parsed.href;
      if (preview) preview.src = url;
      recordPreviewVisit(url, parsed.hostname);
    }
    currentUrl = url;
    showingStart = false;
  }
  settings.sync();
  await browserError.clear();
  hasView = true;
  browserTools.setExists(true);
  controls?.setAddress(
    displayAddress(
      localHistory(currentUrl) ? "" : currentUrl,
      loadHideCurrentUrl(),
    ),
  );
  scheduleBounds();
}

async function updateUserAgent(
  mode: UserAgentMode,
  customValue = customUserAgent,
) {
  const selected = validateCustomUserAgent(customValue, mode === "custom");
  if (mode === userAgentMode && selected === customUserAgent) return;
  if (native)
    await invoke("set_browser_ua", {
      mode,
      mobileAgent: mobileUserAgent(),
      customAgent: selected,
    });
  else if (preview) {
    preview.setAttribute("src", preview.src);
  }
  saveUserAgent(mode);
  saveCustomUserAgent(selected);
  customUserAgent = selected;
  userAgentMode = mode;
  settings.sync();
}

async function updateAvatar(value: string | null) {
  saveSelfAvatar(value);
  await flushConfiguration();
  const source = createThemeContext(activeTheme).avatar;
  updateSelfAvatarElements(app, source);
  if (native) await invoke("set_self_avatar", { avatar: value });
  else if (preview?.contentDocument)
    updateSelfAvatarElements(preview.contentDocument, source);
}

async function updateMessages(theme: Theme, value: Conversation | null) {
  const conversation = validateConversation(
    value ?? theme.defaultConversation ?? { users: [], sessions: [] },
  );
  await authorizeAvatarSources(conversation.sessions, conversation.users);
  saveConversation(conversation, messageKey(theme));
  await flushConfiguration();
  if (theme.id !== activeTheme.id) return;
  activeTheme.onMessagesChanged?.({
    root: app,
    context: createThemeContext(activeTheme),
  });
  if (showingStart) await showStart();
}

async function showStart() {
  await flushConfiguration();
  if (native) await invoke("show_start", { theme: activeTheme.id });
  else if (preview) preview.src = `./start.html?theme=${activeTheme.id}`;
}

async function showHistory() {
  browserTools.closeFind(false);
  await browserError.clear();
  if (native) {
    await invoke("show_history");
  } else {
    hasView = true;
    browserTools.setExists(true);
    if (!preview?.isConnected) render();
    const url = new URL("./history.html", location.href).href;
    if (preview) preview.src = url;
    currentUrl = url;
    showingStart = false;
    controls?.setAddress("");
    preview?.focus();
  }
  scheduleBounds();
}

async function switchTheme(id: string) {
  if (activeTheme.id === id) return;
  await setOverlay("theme-picker", false);
  const nextTheme = getTheme(id);
  validateShell(
    nextTheme.renderShell({ ...createThemeContext(nextTheme), themes }),
  );
  await authorizeAvatarSources(
    createThemeContext(nextTheme).sessions,
    createThemeContext(nextTheme).users,
  );
  activeTheme = nextTheme;
  configurationStorage.setItem("shell-browser.theme", activeTheme.id);
  render();
  if (showingStart) await showStart();
  settings.sync();
}

const siteSettings = createSiteSettingsService();
function applyPreviewSiteSettings() {
  if (native || !preview) return;
  try {
    const page = preview.contentWindow;
    if (page)
      page.eval(
        siteStyleScript(
          readSiteRules(),
          new URL(page.location.href),
          location.origin,
        ),
      );
  } catch {}
}
function syncAddressHints() {
  app
    .querySelectorAll<HTMLElement>('[data-ui="address-hint"]')
    .forEach((hint) => {
      hint.hidden = loadHideCurrentUrl();
    });
  scheduleBounds();
}
const settings = createSettingsWindow({
  getHideCurrentUrl: loadHideCurrentUrl,
  onHideCurrentUrl: async (hidden) => {
    saveHideCurrentUrl(hidden);
    syncAddressHints();
    controls?.setAddress(
      displayAddress(localHistory(currentUrl) ? "" : currentUrl, hidden),
    );
    settings.sync();
  },
  getAppearance: loadAppearance,
  onAppearance: async (mode: Appearance) => {
    if (native)
      await getCurrentWindow().setTheme(mode === "system" ? null : mode);
    saveAppearance(mode);
    settings.sync();
  },
  siteSettings,
  getCurrentUrl: () => currentUrl,
  onSiteSettingsChange: async () => applyPreviewSiteSettings(),
  themes,
  getTheme: () => activeTheme,
  getUserAgent: () => userAgentMode,
  getCustomUserAgent: () => customUserAgent,
  getOpenMode: () => openMode,
  onOpenMode: updateOpenMode,
  onUserAgent: updateUserAgent,
  onAvatar: async (value) => {
    await updateAvatar(value);
    settings.sync();
  },
  onMessages: updateMessages,
  onPluginsChange: async () => {
    activeTheme = getTheme(activeTheme.id);
    await authorizeAvatarSources(
      createThemeContext(activeTheme).sessions,
      createThemeContext(activeTheme).users,
    );
    configurationStorage.setItem("shell-browser.theme", activeTheme.id);
    render();
    if (showingStart) await showStart();
    settings.sync();
  },
  onPluginSettings: async (theme) => {
    if (theme.id !== activeTheme.id) return;
    render();
    if (showingStart) await showStart();
  },
  onTheme: switchTheme,
  bookmarks,
  onBookmarksChanged: () => bookmarkTools.refresh().catch(reportError),
  onBookmarkNavigate: async (url) => {
    await navigateAddress(url);
    settings.close();
  },
});

function render() {
  observer?.disconnect();
  renderController?.abort();
  themeCleanup?.();
  controls?.destroy();
  browserTools.unmount();
  renderController = new AbortController();
  const signal = renderController.signal;
  activateThemeStyles(activeTheme.id);
  document.body.dataset.theme = activeTheme.id;
  app.innerHTML = validateShell(
    activeTheme.renderShell({ ...createThemeContext(activeTheme), themes }),
  );
  controls = mountControls(app, {
    getEditingAddress: () => (localHistory(currentUrl) ? "" : currentUrl),
    getAddress: () =>
      displayAddress(
        localHistory(currentUrl) ? "" : currentUrl,
        loadHideCurrentUrl(),
      ),
    themes,
    theme: activeTheme.id,
    address: displayAddress(
      localHistory(currentUrl) ? "" : currentUrl,
      loadHideCurrentUrl(),
    ),
    onTheme: (id) => {
      queueMicrotask(() => switchTheme(id).catch(reportError));
    },
    onSettings: () => settings.open().catch(reportError),
    bookmarkController: native ? undefined : bookmarkTools.controller,
    onBookmarks: (event) =>
      openBookmarks(event.currentTarget).catch(reportError),
    onBrowserMenu: (event) => openBrowserMenu(event).catch(reportError),
  });
  const slot = app.querySelector<HTMLElement>("[data-browser-slot]");
  const address = app.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    "#address",
  );
  const form = app.querySelector("#address-form");
  if (!slot || !address || !form)
    throw new Error("主题必须提供 WebView 区域、网址输入框和表单");

  const content = browserTools.mount(slot);
  browserError.mount();
  bookmarkTools.close();
  if (!native && hasView) {
    if (!preview) {
      preview = document.createElement("iframe");
      preview.title = "网页内容";
      preview.src = `./start.html?theme=${activeTheme.id}`;
      preview.addEventListener("load", () => {
        applyPreviewSiteSettings();
        try {
          const url = preview?.contentWindow?.location.href;
          if (url && (localStart(url) || localHistory(url))) {
            showingStart = localStart(url);
            currentUrl = showingStart ? "" : url;
            settings.sync();
            controls?.setAddress("");
            browserTools.onNavigation();
          }
          preview?.contentDocument?.addEventListener("keydown", onPreviewKey, {
            capture: true,
          });
        } catch {}
      });
    }
    content.append(preview);
  }
  refreshTimes(app);
  observer = new ResizeObserver(scheduleBounds);
  observer.observe(content);
  window.addEventListener("resize", scheduleBounds, { signal });
  themeCleanup = activeTheme.mountShell?.({
    root: app,
    context: createThemeContext(activeTheme),
    signal,
    scheduleBounds,
    onSettingsChange: () => settings.sync(),
  });
  syncAddressHints();

  form.addEventListener(
    "submit",
    async (event) => {
      event.preventDefault();
      const submitted = address.value.trim();
      if (!submitted) return;
      try {
        await navigateAddress(submitted);
        address.blur();
      } catch (error) {
        reportError(error);
      }
    },
    { signal },
  );
  const selectContact = (event: MouseEvent | KeyboardEvent) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>("[data-contact-id]");
    if (!target || !app.contains(target)) return;
    if (event instanceof KeyboardEvent) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
    }
    const theme = activeTheme;
    const conversation = getConversation(
      messageKey(theme),
      theme.defaultConversation,
    );
    void (async () => {
      const selected = selectConversation(
        conversation,
        target.dataset.contactId!,
      );
      saveConversation(selected, messageKey(theme));
      await flushConfiguration();
      if (activeTheme.id !== theme.id) return;
      activeTheme.onMessagesChanged?.({
        root: app,
        context: createThemeContext(activeTheme),
      });
      showingStart = true;
      currentUrl = "";
      hasView = true;
      browserTools.setExists(true);
      if (!native && !preview) render();
      controls?.setAddress("");
      await browserError.clear();
      await showStart();
      settings.sync();
      scheduleBounds();
    })().catch(reportError);
  };
  app.addEventListener("click", selectContact, { signal });
  app.addEventListener("keydown", selectContact, { signal });
}

function onPreviewKey(event: KeyboardEvent) {
  const action = browserShortcut(event, /Mac/.test(navigator.platform));
  if (!action) return;
  event.preventDefault();
  event.stopPropagation();
  void handleShortcut(action).catch(reportError);
}
if (!native) {
  window.addEventListener("message", (event) => {
    if (
      event.origin !== location.origin ||
      event.source !== preview?.contentWindow ||
      !["shellbro-history-open", "shellbro-history-action"].includes(
        event.data?.type,
      )
    )
      return;
    try {
      if (!localHistory(preview.contentWindow!.location.href)) return;
      if (event.data.type === "shellbro-history-action") {
        if (event.data.action === "back")
          void performAction("back").catch(reportError);
        return;
      }
      if (typeof event.data.url !== "string") return;
      void navigateAddress(event.data.url).catch(reportError);
    } catch {}
  });
}
if (native) {
  await listen<string>("url-changed", ({ payload }) => {
    void browserError.clear().catch(console.error);
    showingStart = localStart(payload);
    currentUrl = showingStart ? "" : payload;
    settings.sync();
    hasView = true;
    browserTools.setExists(true);
    browserTools.onNavigation();
    const address = app.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "#address",
    );
    if (address && !(document.hasFocus() && document.activeElement === address))
      controls?.setAddress(
        displayAddress(
          localHistory(currentUrl) ? "" : currentUrl,
          loadHideCurrentUrl(),
        ),
      );
  });
  await listen<BrowserAction>("browser-shortcut", ({ payload }) => {
    void handleShortcut(payload).catch(reportError);
  });
  await listen<FindResult>("find-result", ({ payload }) =>
    browserTools.onFindResult(payload),
  );
  await listen<string>("bookmark-open", ({ payload }) => {
    void navigateAddress(payload).catch(reportError);
  });
  await listen("bookmarks-changed", () => {
    void bookmarksChanged().catch(reportError);
  });
  await listen<string>("browser-error", ({ payload }) => reportError(payload));
  await listen("browser-closed", () => {
    hasView = false;
    currentUrl = "";
    showingStart = false;
    controls?.setAddress("");
    browserTools.setExists(false);
    void browserError.clear().catch(console.error);
  });
  await listen<boolean>("browser-opened", ({ payload: home }) => {
    hasView = true;
    browserTools.setExists(true);
    scheduleBounds();
    if (home) void showStart().catch(reportError);
  });
  const status = await invoke<{
    exists: boolean;
    current: { home: boolean; url: string } | null;
  }>("get_browser_status");
  hasView = status.exists;
  browserTools.setExists(hasView);
  showingStart = !status.current || status.current.home;
  currentUrl = showingStart ? "" : status.current!.url;
} else document.addEventListener("keydown", onPreviewKey, { capture: true });
try {
  await authorizeAvatarSources(
    createThemeContext(activeTheme).sessions,
    createThemeContext(activeTheme).users,
  );
  render();
} catch (error) {
  activeTheme = getTheme("wechat");
  configurationStorage.setItem("shell-browser.theme", activeTheme.id);
  render();
  reportError(error);
}
if (native && hasView && showingStart) await showStart();
startBackgroundRefresh(() => refreshTimes(app));

window.addEventListener(
  "configuration-loaded",
  () => void browserError.clear("configuration").catch(console.error),
);
let configurationRefresh = Promise.resolve();
window.addEventListener("configuration-error", (event) =>
  reportError((event as CustomEvent).detail, "configuration"),
);
window.addEventListener("storage", (event) => {
  if (!native || !event.key) return;
  const key = event.key;
  if (!key.startsWith("shell-browser.") || key.endsWith(".draft")) return;
  configurationRefresh = configurationRefresh
    .then(async () => {
      if (key === "shell-browser.theme") {
        const selected = getTheme(configurationStorage.getItem(key));
        if (selected.id !== activeTheme.id) await switchTheme(selected.id);
      } else if (key === "shell-browser.appearance") {
        const mode = loadAppearance();
        await getCurrentWindow().setTheme(mode === "system" ? null : mode);
      } else if (
        key === "shell-browser.user-agent" ||
        key === "shell-browser.custom-user-agent"
      ) {
        const mode = loadUserAgent();
        const custom = loadCustomUserAgent();
        if (mode !== userAgentMode || custom !== customUserAgent)
          await updateUserAgent(mode, custom);
      } else if (key === "shell-browser.url-opening") {
        const mode = loadOpenMode();
        if (mode !== openMode) await updateOpenMode(mode);
      } else if (key === "shell-browser.hide-current-url") {
        syncAddressHints();
        controls?.setAddress(
          displayAddress(
            localHistory(currentUrl) ? "" : currentUrl,
            loadHideCurrentUrl(),
          ),
        );
      } else if (key === "shell-browser.self-avatar") {
        await updateAvatar(configurationStorage.getItem(key));
      } else if (
        key === messageKey(activeTheme) ||
        key === `shell-browser.plugin.${activeTheme.id}.settings` ||
        key === `shell-browser.plugin.${activeTheme.id}.layout` ||
        key === "shell-browser.preferences"
      ) {
        await authorizeAvatarSources(
          createThemeContext(activeTheme).sessions,
          createThemeContext(activeTheme).users,
        );
        render();
        if (showingStart) await showStart();
      }
      settings.sync();
    })
    .catch(reportError);
});
