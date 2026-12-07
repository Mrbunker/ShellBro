import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  getTheme,
  themes,
  refreshPlugins,
  activateThemeStyles,
} from "./plugins/registry.js";
import { initializeTimeline, refreshTimes } from "./time.js";
import { createSettings } from "./settings/index.jsx";
import { saveSelfAvatar, updateSelfAvatarElements } from "./self-avatar.js";
import { mountControls } from "./ui.jsx";
import { saveConversation, messageKey } from "./chat-messages.js";
import { createThemeContext } from "./plugins/sdk.js";
import { validateShell } from "./plugins/manifest.js";
import { createBrowserError } from "./host/browser-error.js";
import { createBrowserView } from "./host/browser-view.js";
import { startBackgroundRefresh } from "./host/background-refresh.js";
import {
  loadUserAgent,
  saveUserAgent,
  mobileUserAgent,
  loadCustomUserAgent,
  saveCustomUserAgent,
  validateCustomUserAgent,
} from "./user-agent.js";
import { createBrowserTools } from "./browser-tools.jsx";
import { browserShortcut } from "./shortcuts.js";
import { loadOpenMode, saveOpenMode } from "./url-opening.js";
import { createBookmarksService } from "./bookmarks.js";
import { createBookmarkTools } from "./bookmark-tools.jsx";
import {
  loadHideCurrentUrl,
  migrateLegacyAddressDisplay,
  displayAddress,
} from "./address-display.js";
import { authorizeAvatarSources } from "./avatar-source.js";
import {
  createSiteSettingsService,
  readSiteRules,
  siteStyleScript,
} from "./site-settings.js";
import "./style.css";

const native = isTauri();
const app = document.querySelector("#app");
const uaConfiguration = native
  ? await invoke("get_browser_ua_config")
  : { mode: loadUserAgent(), customAgent: loadCustomUserAgent() };
let userAgentMode = uaConfiguration.mode;
let customUserAgent = uaConfiguration.customAgent || "";
saveUserAgent(userAgentMode);
saveCustomUserAgent(customUserAgent);
let openMode = native ? await invoke("get_open_mode") : loadOpenMode();
saveOpenMode(openMode);
let hasView = true;
let previewZoom = 1;
const closedPreview = [];
const previewHistory = [];
await refreshPlugins();
migrateLegacyAddressDisplay(themes);
let activeTheme = getTheme(localStorage.getItem("shell-browser.theme"));
let currentUrl = "";
let showingStart = true;
let observer;
let controls;
let themeCleanup;
let preview;
let renderController;
const { setOverlay, syncBounds, scheduleBounds } = createBrowserView(
  app,
  reportError,
  (kind) => browserError.clear(kind),
);
const browserError = createBrowserError(app, setOverlay);
initializeTimeline();
if (!native) document.body.classList.add("preview");

function reportError(error, kind = "browser") {
  console.error(error);
  browserError.show(error, kind);
}

const browserTools = createBrowserTools({
  action: (action, extra = {}) =>
    performAction(action, extra).catch(reportError),
  navigate: (address) => navigateAddress(address),
  getHistory: () =>
    native ? invoke("get_history") : Promise.resolve(previewHistory),
  overlay: setOverlay,
  scheduleBounds,
});

const bookmarks = createBookmarksService(() =>
  hasView && !showingStart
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
async function openBookmarks(anchor) {
  anchor ||=
    app.querySelector('[data-ui="bookmarks-button"] button') ||
    app.querySelector("#open-settings");
  if (native) {
    const rect = anchor.getBoundingClientRect();
    await invoke("show_bookmarks_menu", { x: rect.left, y: rect.top });
  } else await bookmarkTools.toggle(anchor);
}
async function openBrowserMenu(event) {
  const anchor = event.currentTarget;
  if (native) {
    const rect = anchor.getBoundingClientRect();
    await invoke("show_browser_menu", { x: rect.left, y: rect.bottom + 6 });
  } else bookmarkTools.openMenu(anchor);
}

function localStart(url) {
  const page = new URL(url);
  const start = new URL("./start.html", location.href);
  return page.origin === start.origin && page.pathname === start.pathname;
}
async function performAction(action, extra = {}) {
  if (native) {
    await invoke("browser_action", { request: { action, ...extra } });
    return;
  }
  if (action === "close") {
    if (hasView) {
      closedPreview.push(currentUrl);
      preview?.remove();
      hasView = false;
      currentUrl = "";
      controls.setAddress("");
      browserTools.setExists(false);
      void browserError.clear().catch(console.error);
    }
    return;
  }
  if (action === "reopen") {
    if (!closedPreview.length) return;
    const address = closedPreview.pop();
    hasView = true;
    browserTools.setExists(true);
    render();
    await navigateAddress(address);
    return;
  }
  if (!hasView) return;
  if (action === "focus-page") {
    preview?.focus();
    return;
  }
  if (action === "focus-shell") return;
  const page = preview?.contentWindow;
  if (action === "reload" || action === "force-reload") {
    preview.src = preview.src;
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
        action === "top" ? 0 : page.document.scrollingElement.scrollHeight,
      );
    if (action === "find") {
      const found = page.find(extra.query, false, !!extra.backwards, true);
      browserTools.onFindResult({
        query: extra.query,
        requestId: extra.requestId,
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
      page.document.documentElement.style.zoom = previewZoom;
    }
  } catch (error) {
    reportError("此操作请在桌面应用的原生网页中使用");
  }
}
async function handleShortcut(action) {
  if (action === "bookmark-add") return bookmarkTools.addCurrent();
  if (action === "bookmarks") return openBookmarks();
  if (action === "bookmarks-manage") return settings.open("bookmarks");
  if (action === "focus-address") {
    if (native) await performAction("focus-shell");
    const address = app.querySelector("#address");
    address.focus();
    address.select();
    return;
  }
  if (action === "history") {
    if (native) await performAction("focus-shell");
    await browserTools.openHistory();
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
      (field.tagName === "INPUT" || field.tagName === "TEXTAREA") &&
      typeof field.selectionStart === "number"
    ) {
      const position = action === "top" ? 0 : field.value.length;
      field.setSelectionRange(position, position);
      return;
    }
  }
  await performAction(action);
}
async function updateOpenMode(mode) {
  if (native) await invoke("set_open_mode", { mode });
  saveOpenMode(mode);
  openMode = mode;
  settings.sync();
}
async function navigateAddress(address) {
  const submitted = address.trim();
  if (!submitted) {
    await showStart();
    showingStart = true;
    currentUrl = "";
  } else {
    let url;
    if (native) {
      const result = await invoke("navigate", { address: submitted });
      if (result.external) {
        await browserError.clear();
        controls.setAddress(
          displayAddress(currentUrl, loadHideCurrentUrl(activeTheme)),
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
      preview.src = url;
      previewHistory.unshift({
        url,
        title: parsed.hostname,
        visitedAt: Date.now(),
      });
    }
    currentUrl = url;
    showingStart = false;
  }
  await browserError.clear();
  hasView = true;
  browserTools.setExists(true);
  controls.setAddress(
    displayAddress(currentUrl, loadHideCurrentUrl(activeTheme)),
  );
  scheduleBounds();
}

async function updateUserAgent(mode, customValue = customUserAgent) {
  const selected = validateCustomUserAgent(customValue, mode === "custom");
  if (mode === userAgentMode && selected === customUserAgent) return;
  if (native)
    await invoke("set_browser_ua", {
      mode,
      mobileAgent: mobileUserAgent(),
      customAgent: selected,
    });
  else if (preview) {
    preview.src = preview.src;
  }
  saveUserAgent(mode);
  saveCustomUserAgent(selected);
  customUserAgent = selected;
  userAgentMode = mode;
  settings.sync();
}

async function updateAvatar(value) {
  saveSelfAvatar(value);
  const source = createThemeContext(activeTheme).avatar;
  updateSelfAvatarElements(app, source);
  if (native) await invoke("set_self_avatar", { avatar: value });
  else if (preview?.contentDocument)
    updateSelfAvatarElements(preview.contentDocument, source);
}

async function updateMessages(theme, value) {
  await authorizeAvatarSources(value.contacts);
  saveConversation(value, messageKey(theme), theme.defaultContacts);
  if (theme.id !== activeTheme.id) return;
  activeTheme.onMessagesChanged?.({
    root: app,
    context: createThemeContext(activeTheme),
  });
  if (showingStart) await showStart();
}

async function showStart() {
  if (native) await invoke("show_start", { theme: activeTheme.id });
  else preview.src = `./start.html?theme=${activeTheme.id}`;
}

async function switchTheme(id) {
  if (activeTheme.id === id) return;
  await setOverlay("theme-picker", false);
  const nextTheme = getTheme(id);
  validateShell(
    nextTheme.renderShell({ ...createThemeContext(nextTheme), themes }),
  );
  await authorizeAvatarSources(createThemeContext(nextTheme).contacts);
  activeTheme = nextTheme;
  localStorage.setItem("shell-browser.theme", activeTheme.id);
  render();
  if (showingStart) await showStart();
  settings.sync();
}

const siteSettings = createSiteSettingsService();
function applyPreviewSiteSettings() {
  if (native || !preview) return;
  try {
    preview.contentWindow.eval(
      siteStyleScript(readSiteRules(), location.origin),
    );
  } catch {}
}
const settings = createSettings({
  siteSettings,
  getCurrentUrl: () => currentUrl,
  onSiteSettingsChange: () => applyPreviewSiteSettings(),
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
    await authorizeAvatarSources(createThemeContext(activeTheme).contacts);
    localStorage.setItem("shell-browser.theme", activeTheme.id);
    render();
    if (showingStart) await showStart();
    settings.sync();
  },
  onPluginSettings: async (theme, field) => {
    if (theme.id !== activeTheme.id) return;
    if (field.key === "hideCurrentUrl") {
      controls?.setAddress(
        displayAddress(currentUrl, loadHideCurrentUrl(activeTheme)),
      );
      return;
    }
    render();
    if (showingStart) await showStart();
  },
  onTheme: (id) => switchTheme(id).catch(reportError),
  bookmarks,
  onBookmarksChanged: () => bookmarkTools.refresh().catch(reportError),
  onBookmarkNavigate: async (url) => {
    await navigateAddress(url);
    settings.close();
  },
  onOpen: () => setOverlay("settings", true),
  onClose: async () => {
    await syncBounds();
    await setOverlay("settings", false);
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
    themes,
    theme: activeTheme.id,
    address: displayAddress(currentUrl, loadHideCurrentUrl(activeTheme)),
    onTheme: (id) => {
      queueMicrotask(() => switchTheme(id).catch(reportError));
    },
    onPickerOpen: () => setOverlay("theme-picker", true).catch(reportError),
    onPickerClose: () => setOverlay("theme-picker", false).catch(reportError),
    onSettings: () => settings.open().catch(reportError),
    bookmarkController: native ? undefined : bookmarkTools.controller,
    onBookmarks: (event) =>
      openBookmarks(event.currentTarget).catch(reportError),
    onBrowserMenu: (event) => openBrowserMenu(event).catch(reportError),
  });
  const slot = app.querySelector("[data-browser-slot]");
  const address = app.querySelector("#address");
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
          preview.contentDocument.addEventListener("keydown", onPreviewKey, {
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
  scheduleBounds();

  address.addEventListener("focus", () => address.select(), { signal });
  form.addEventListener(
    "submit",
    async (event) => {
      event.preventDefault();
      const submitted = address.value.trim();
      try {
        await navigateAddress(submitted);
        address.blur();
      } catch (error) {
        reportError(error);
      }
    },
    { signal },
  );
}

function onPreviewKey(event) {
  const action = browserShortcut(event, /Mac/.test(navigator.platform));
  if (!action) return;
  event.preventDefault();
  event.stopPropagation();
  void handleShortcut(action).catch(reportError);
}
if (native) {
  await listen("url-changed", ({ payload }) => {
    void browserError.clear().catch(console.error);
    showingStart = localStart(payload);
    currentUrl = showingStart ? "" : payload;
    hasView = true;
    browserTools.setExists(true);
    browserTools.onNavigation();
    const address = app.querySelector("#address");
    if (address && !(document.hasFocus() && document.activeElement === address))
      controls?.setAddress(
        displayAddress(currentUrl, loadHideCurrentUrl(activeTheme)),
      );
  });
  await listen("browser-shortcut", ({ payload }) => {
    void handleShortcut(payload).catch(reportError);
  });
  await listen("find-result", ({ payload }) =>
    browserTools.onFindResult(payload),
  );
  await listen("bookmark-open", ({ payload }) => {
    void navigateAddress(payload).catch(reportError);
  });
  await listen("bookmarks-changed", () => {
    void bookmarksChanged().catch(reportError);
  });
  await listen("browser-error", ({ payload }) => reportError(payload));
  await listen("browser-closed", () => {
    hasView = false;
    currentUrl = "";
    showingStart = false;
    controls?.setAddress("");
    browserTools.setExists(false);
    void browserError.clear().catch(console.error);
  });
  await listen("browser-opened", ({ payload: home }) => {
    hasView = true;
    browserTools.setExists(true);
    scheduleBounds();
    if (home) void showStart().catch(reportError);
  });
  const status = await invoke("get_browser_status");
  hasView = status.exists;
  browserTools.setExists(hasView);
  showingStart = !status.current || status.current.home;
  currentUrl = showingStart ? "" : status.current.url;
} else document.addEventListener("keydown", onPreviewKey, { capture: true });
try {
  await authorizeAvatarSources(createThemeContext(activeTheme).contacts);
  render();
} catch (error) {
  activeTheme = getTheme("wechat");
  localStorage.setItem("shell-browser.theme", activeTheme.id);
  render();
  reportError(error);
}
if (native && hasView && showingStart) await showStart();
startBackgroundRefresh(() => refreshTimes(app));
