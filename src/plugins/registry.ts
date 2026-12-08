import type { Theme, ThemeDefinition, InstalledPlugin } from "../types.ts";
import { errorMessage } from "../errors.ts";
import { invoke, isTauri, convertFileSrc } from "@tauri-apps/api/core";
import { validateManifest, validateTheme, validateShell } from "./manifest.ts";
import { createThemeContext } from "./sdk.ts";
import { validateConversation } from "../chat-messages.ts";

const modules = import.meta.glob<ThemeDefinition>("./*/plugin.ts", {
  eager: true,
  import: "default",
});
const builtinOrder = ["minimal", "wechat", "feishu"];
export const themes: Theme[] = Object.values(modules)
  .sort((a, b) => builtinOrder.indexOf(a.id) - builtinOrder.indexOf(b.id))
  .map((theme) => ({
    ...validateTheme(theme),
    ...validateManifest(theme),
    builtin: true,
  }));
const builtinThemes = [...themes];
export const pluginFailures: (InstalledPlugin & { error: string })[] = [];
let installed: InstalledPlugin[] = [];
const links = new Map<string, HTMLLinkElement[]>();

function resourceUrl(record: InstalledPlugin, file: string) {
  return convertFileSrc(
    `${record.manifest.id}/${record.revision}/${file}`,
    "theme",
  ).replace(/%2F/gi, "/");
}

export async function loadRepositoryTheme(
  record: InstalledPlugin,
  baseUrl?: string,
): Promise<Theme> {
  const manifest = validateManifest(record.manifest);
  const asset = (file: string) =>
    baseUrl ? new URL(file, baseUrl).href : resourceUrl(record, file);
  const module = await import(/* @vite-ignore */ asset(manifest.entry));
  const implementation = validateTheme(module.default);
  const theme: Theme = {
    ...implementation,
    ...manifest,
    builtin: false,
    repository: record.repository,
    revision: record.revision,
    asset,
  };
  if (theme.features.includes("messages"))
    theme.defaultConversation = validateConversation(
      theme.defaultConversation ?? { users: [], sessions: [] },
    );
  const context = { ...createThemeContext(theme), themes };
  validateShell(theme.renderShell(context));
  if (typeof theme.renderStart(context) !== "string")
    throw new Error("renderStart 必须返回 HTML 字符串");
  return theme;
}

export async function refreshPlugins() {
  installed = isTauri() ? await invoke<InstalledPlugin[]>("list_plugins") : [];
  pluginFailures.splice(0);
  const loaded: Theme[] = [];
  for (const record of installed) {
    try {
      if (
        builtinThemes.some((theme) => theme.id === record.manifest.id) ||
        loaded.some((theme) => theme.id === record.manifest.id)
      )
        throw new Error("插件 ID 重复");
      loaded.push(await loadRepositoryTheme(record));
    } catch (error) {
      pluginFailures.push({ ...record, error: errorMessage(error) });
    }
  }
  for (const [id, elements] of links) {
    elements.forEach((link) => link.remove());
    links.delete(id);
  }
  for (const theme of loaded) {
    const elements = theme.styles.map((file) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = theme.asset!(file);
      link.dataset.pluginStyle = theme.id;
      document.head.append(link);
      return link;
    });
    links.set(theme.id, elements);
  }
  themes.splice(0, themes.length, ...builtinThemes, ...loaded);
  return themes;
}

export function getInstalledPlugins() {
  return installed;
}
export function getTheme(id: string | null): Theme {
  return (
    themes.find((theme) => theme.id === id) ||
    themes.find((theme) => theme.id === "wechat")!
  );
}
export async function installPlugin(repository: string) {
  if (!isTauri()) throw new Error("请在桌面应用中使用仓库 URL 安装");
  const record = await invoke<InstalledPlugin>("install_plugin", {
    repository,
  });
  await refreshPlugins();
  const failure = pluginFailures.find(
    (plugin) => plugin.manifest.id === record.manifest.id,
  );
  if (failure) throw new Error(`已下载，但插件加载失败：${failure.error}`);
  return getTheme(record.manifest.id);
}
export async function removePlugin(id: string) {
  await invoke("remove_plugin", { id });
  await refreshPlugins();
}

export function activateThemeStyles(id: string) {
  for (const [themeId, elements] of links)
    elements.forEach((link) => {
      link.disabled = themeId !== id;
    });
}
