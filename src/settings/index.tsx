import type {
  Theme,
  UserAgentMode,
  OpenMode,
  Conversation,
  PluginSetting,
  BookmarksService,
  SiteSettingsService,
  Awaitable,
} from "../types.ts";
export interface SettingsOptions {
  getHideCurrentUrl: () => boolean;
  onHideCurrentUrl: (hidden: boolean) => Promise<void>;
  getAppearance: () => Appearance;
  onAppearance: (mode: Appearance) => Promise<void>;
  themes: Theme[];
  getTheme: () => Theme;
  getUserAgent: () => UserAgentMode;
  getCustomUserAgent: () => string;
  getOpenMode: () => OpenMode;
  onOpenMode: (mode: OpenMode) => Promise<void>;
  onUserAgent: (mode: UserAgentMode, custom?: string) => Promise<void>;
  onAvatar: (value: string | null) => Promise<void>;
  onMessages: (theme: Theme, value: Conversation | null) => Promise<void>;
  onTheme: (id: string) => Awaitable;
  onPluginsChange: () => Promise<void>;
  onPluginSettings: (theme: Theme, field: PluginSetting) => Promise<void>;
  siteSettings: SiteSettingsService;
  getCurrentUrl: () => string;
  onSiteSettingsChange: () => Promise<void>;
  bookmarks: BookmarksService;
  onBookmarkNavigate: (url: string) => Promise<void>;
  onBookmarksChanged: () => Awaitable;
}
import { errorMessage } from "../errors.ts";
import type { Appearance } from "../appearance.ts";
import { useState } from "react";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { isTauri } from "@tauri-apps/api/core";
import { createRoot } from "react-dom/client";
import { Button } from "@ui-sdk/react/button";
import UAControls from "./ua-controls.tsx";
import { RadioChoices } from "../ui.tsx";
import { messageKey } from "../chat-messages.ts";
import { createThemeContext } from "../plugins/sdk.ts";
import SiteSettings from "./site-settings.tsx";
import AvatarSettings from "./avatar-settings.tsx";
import MessageEditor from "./message-editor.tsx";
import PluginManager from "./plugin-manager.tsx";
import BookmarkManager from "./bookmark-manager.tsx";
import PluginFields from "./plugin-fields.tsx";

function UserAgentSettings({
  value,
  customValue,
  onChange,
}: {
  value: UserAgentMode;
  customValue: string;
  onChange: SettingsOptions["onUserAgent"];
}) {
  const [selected, setSelected] = useState(value);
  const [custom, setCustom] = useState(customValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(
    mode: UserAgentMode,
    agent = mode === "custom" ? custom : customValue,
  ) {
    setSelected(mode);
    setError("");
    if (mode === "custom" && !agent.trim()) return;
    setBusy(true);
    try {
      await onChange(mode, agent);
    } catch (error) {
      setError(errorMessage(error));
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
function OpeningSettings({
  value,
  onChange,
}: {
  value: OpenMode;
  onChange: SettingsOptions["onOpenMode"];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(mode: OpenMode) {
    setBusy(true);
    setError("");
    try {
      await onChange(mode);
    } catch (error) {
      setError(errorMessage(error));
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

function AddressDisplaySettings({
  value,
  onChange,
}: {
  value: boolean;
  onChange: SettingsOptions["onHideCurrentUrl"];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(hidden: boolean) {
    setBusy(true);
    setError("");
    try {
      await onChange(hidden);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <div className="settings-section-heading">
        <h2>
          <label htmlFor="settings-hide-current-url">
            输入框不展示当前 URL
          </label>
        </h2>
        <Switch
          id="settings-hide-current-url"
          aria-label="输入框不展示当前 URL"
          checked={value}
          disabled={busy}
          onCheckedChange={change}
        >
          <SwitchThumb />
        </Switch>
      </div>
      {error && (
        <p role="alert" className="settings-error">
          {error}
        </p>
      )}
    </section>
  );
}

function AppearanceSettings({
  value,
  onChange,
}: {
  value: Appearance;
  onChange: SettingsOptions["onAppearance"];
}) {
  const [error, setError] = useState("");
  async function change(mode: Appearance) {
    setError("");
    try {
      await onChange(mode);
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  return (
    <section>
      <h2>颜色模式</h2>
      <p>跟随系统或固定浅色、深色，应用于所有主题。</p>
      <RadioChoices
        id="settings-appearance"
        label="颜色模式"
        value={value}
        options={[
          { value: "system", label: "跟随系统" },
          { value: "light", label: "浅色" },
          { value: "dark", label: "深色" },
        ]}
        onChange={change}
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
  getHideCurrentUrl,
  onHideCurrentUrl,
  getAppearance,
  onAppearance,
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
}: SettingsOptions) {
  const container = document.createElement("div");
  container.id = "settings-root";
  document.body.append(container);
  const root = createRoot(container);
  let category = "general";
  let bookmarkRevision = 0;
  function Settings() {
    const setCategory = (value: string) => {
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
      <div id="settings-dialog" className="settings-panel">
        <header className="settings-header" data-tauri-drag-region>
          <h1 data-tauri-drag-region>设置</h1>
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
                <h2>界面外观</h2>
                <p>切换外观时保留正在浏览的网页。</p>
                <RadioChoices
                  id="settings-theme"
                  label="界面外观"
                  options={themes.map((theme) => ({
                    value: theme.id,
                    label: theme.name,
                  }))}
                  value={getTheme().id}
                  onChange={onTheme}
                />
              </section>
              <AppearanceSettings
                value={getAppearance()}
                onChange={onAppearance}
              />
              <UserAgentSettings
                value={getUserAgent()}
                customValue={getCustomUserAgent()}
                onChange={onUserAgent}
              />
              <OpeningSettings value={getOpenMode()} onChange={onOpenMode} />
              <AddressDisplaySettings
                value={getHideCurrentUrl()}
                onChange={onHideCurrentUrl}
              />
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
                    themeId={theme.id}
                    storageKey={messageKey(theme)}
                    defaultConversation={theme.defaultConversation}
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
      </div>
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
    open(selected?: string) {
      if (selected) category = selected;
      sync();
    },
  };
}
