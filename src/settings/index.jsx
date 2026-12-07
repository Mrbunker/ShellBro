import React, { useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { createRoot } from "react-dom/client";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogClose,
} from "@ui-sdk/react/dialog";
import UAControls from "./ua-controls.jsx";
import { RadioChoices } from "../ui.jsx";
import { messageKey } from "../chat-messages.js";
import { createThemeContext } from "../plugins/sdk.js";
import SiteSettings from "./site-settings.jsx";
import AvatarSettings from "./avatar-settings.jsx";
import MessageEditor from "./message-editor.jsx";
import PluginManager from "./plugin-manager.jsx";
import BookmarkManager from "./bookmark-manager.jsx";
import PluginFields from "./plugin-fields.jsx";

function UserAgentSettings({ value, customValue, onChange }) {
  const [selected, setSelected] = useState(value);
  const [custom, setCustom] = useState(customValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(
    mode,
    agent = mode === "custom" ? custom : customValue,
  ) {
    setSelected(mode);
    setError("");
    if (mode === "custom" && !agent.trim()) return;
    setBusy(true);
    try {
      await onChange(mode, agent);
    } catch (error) {
      setError(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>User-Agent</h2>
      <p>
        用于跟随通用 UA 的网站。{!isTauri() && "UA 切换仅在桌面应用中生效。"}
      </p>
      <UAControls
        id="settings-ua"
        mode={selected}
        custom={custom}
        onModeChange={change}
        onCustomChange={setCustom}
        disabled={busy}
      />
      {selected === "custom" && (
        <Button
          className="ua-save"
          disabled={busy || !custom.trim()}
          onClick={() => change("custom", custom)}
        >
          保存 UA
        </Button>
      )}
      {error && (
        <p role="alert" className="settings-error">
          {error}
        </p>
      )}
    </section>
  );
}
function OpeningSettings({ value, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(mode) {
    setBusy(true);
    setError("");
    try {
      await onChange(mode);
    } catch (error) {
      setError(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>网址打开方式</h2>
      <p>
        地址栏和网页链接按此方式打开。
        {!isTauri() && "默认浏览器选项仅在桌面应用中生效。"}
        {value === "external" && "默认浏览器使用自己的 UA 设置。"}
      </p>
      <RadioChoices
        id="settings-url-opening"
        label="网址打开方式"
        options={[
          { value: "app", label: "应用内打开" },
          { value: "external", label: "默认浏览器打开" },
        ]}
        value={value}
        onChange={change}
        disabled={busy}
      />
      {error && (
        <p role="alert" className="settings-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function createSettings({
  themes,
  getTheme,
  getUserAgent,
  getCustomUserAgent,
  getOpenMode,
  onOpenMode,
  onUserAgent,
  onAvatar,
  onMessages,
  onTheme,
  onPluginsChange,
  onPluginSettings,
  siteSettings,
  getCurrentUrl,
  onSiteSettingsChange,
  bookmarks,
  onBookmarkNavigate,
  onBookmarksChanged,
  onOpen,
  onClose,
}) {
  const container = document.createElement("div");
  container.id = "settings-root";
  document.body.append(container);
  const root = createRoot(container);
  let open = false;
  let category = "general";
  let bookmarkRevision = 0;
  function Settings() {
    const setCategory = (value) => {
      category = value;
      sync();
    };
    const selected =
      category === "general" ||
      category === "bookmarks" ||
      category === "sites" ||
      themes.some((theme) => theme.id === category)
        ? category
        : "general";
    const categories = [
      { id: "general", name: "通用" },
      { id: "bookmarks", name: "收藏夹" },
      { id: "sites", name: "网站设置" },
      ...themes.map((theme, index) => ({
        id: theme.id,
        name: `主题 ${index + 1} ${theme.name}`,
      })),
    ];
    return (
      <Dialog
        open={open}
        onOpenChange={(value) => {
          open = value;
          sync();
        }}
        onOpenChangeComplete={(value) => {
          if (!value) onClose();
        }}
      >
        <DialogBackdrop className="settings-backdrop" />
        <DialogContent
          id="settings-dialog"
          keepMounted
          finalFocus={() => document.querySelector("#open-settings")}
        >
          <header className="settings-header">
            <DialogTitle>设置</DialogTitle>
            <DialogClose className="settings-close" aria-label="关闭设置">
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="m4 4 8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </DialogClose>
          </header>
          <div className="settings-layout">
            <nav className="settings-nav" aria-label="设置分类">
              {categories.map((item) => (
                <Button
                  key={item.id}
                  className="settings-nav-item"
                  aria-current={selected === item.id ? "page" : undefined}
                  aria-controls={`settings-${item.id}`}
                  onClick={() => setCategory(item.id)}
                >
                  {item.name}
                </Button>
              ))}
            </nav>
            <main className="settings-content">
              <div id="settings-general" hidden={selected !== "general"}>
                <section>
                  <h2>界面主题</h2>
                  <p>切换外观时保留正在浏览的网页。</p>
                  <RadioChoices
                    id="settings-theme"
                    label="界面主题"
                    options={themes.map((theme) => ({
                      value: theme.id,
                      label: theme.name,
                    }))}
                    value={getTheme().id}
                    onChange={onTheme}
                  />
                </section>
                <UserAgentSettings
                  value={getUserAgent()}
                  customValue={getCustomUserAgent()}
                  onChange={onUserAgent}
                />
                <OpeningSettings value={getOpenMode()} onChange={onOpenMode} />
                <PluginManager onChange={onPluginsChange} />
              </div>
              <div id="settings-sites" hidden={selected !== "sites"}>
                <SiteSettings
                  service={siteSettings}
                  getCurrentUrl={getCurrentUrl}
                  onChange={onSiteSettingsChange}
                />
              </div>
              <div id="settings-bookmarks" hidden={selected !== "bookmarks"}>
                <BookmarkManager
                  service={bookmarks}
                  revision={bookmarkRevision}
                  onNavigate={onBookmarkNavigate}
                  onChanged={onBookmarksChanged}
                />
              </div>
              {themes.map((theme) => (
                <div
                  id={`settings-${theme.id}`}
                  key={`${theme.id}-${theme.revision || theme.version}`}
                  hidden={selected !== theme.id}
                >
                  {theme.features.includes("avatar") && (
                    <AvatarSettings
                      avatar={createThemeContext(theme).avatar}
                      onAvatar={onAvatar}
                    />
                  )}
                  {theme.features.includes("messages") && (
                    <MessageEditor
                      storageKey={messageKey(theme)}
                      defaults={theme.defaultMessages || []}
                      defaultContacts={theme.defaultContacts || []}
                      onMessages={(value) => onMessages(theme, value)}
                    />
                  )}
                  <PluginFields theme={theme} onChange={onPluginSettings} />
                  {!theme.features.length && !theme.settings.length && (
                    <section>
                      <h2>{theme.name}主题</h2>
                      <p className="settings-empty">暂无专属设置。</p>
                    </section>
                  )}
                </div>
              ))}
            </main>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
  function sync() {
    root.render(<Settings />);
  }
  sync();
  return {
    sync,
    bookmarksChanged() {
      bookmarkRevision++;
      sync();
    },
    close() {
      open = false;
      sync();
    },
    async open(selected) {
      if (selected) category = selected;
      await onOpen();
      open = true;
      sync();
    },
  };
}
