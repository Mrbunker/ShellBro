import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface ConfigurationSnapshot {
  directory: string;
  values: Record<string, string>;
  avatarFiles?: string[];
  avatarAliases?: Record<string, string>;
}
const generalKeys = new Set([
  "shell-browser.theme",
  "shell-browser.appearance",
  "shell-browser.hide-current-url",
  "shell-browser.preferences",
  "shell-browser.user-agent",
  "shell-browser.custom-user-agent",
  "shell-browser.url-opening",
  "shell-browser.self-avatar",
]);
function managed(key: string) {
  return (
    generalKeys.has(key) ||
    /^shell-browser\.(?:wechat\.messages(?:\.draft)?|plugin\.[a-zA-Z0-9_-]+\.(?:settings|layout|messages(?:\.draft)?))$/.test(
      key,
    )
  );
}
interface ConfigurationState {
  cache?: Record<string, string>;
  committed?: Record<string, string>;
  pending: Map<string, number>;
  directory?: string;
  avatarFiles?: string[];
  avatarAliases?: Record<string, string>;
  writes: Promise<void>;
  revision: number;
  failure?: unknown;
  initializing?: Promise<void>;
}
// Repository themes bundle their own modules; all bundles share the host cache.
const host = globalThis as typeof globalThis & {
  __shellBroConfiguration?: ConfigurationState;
};
const state: ConfigurationState = (host.__shellBroConfiguration ||= {
  writes: Promise.resolve(),
  revision: 0,
  pending: new Map(),
});

function sameConfigurationValue(key: string, left?: string, right?: string) {
  if (left === right) return true;
  if (
    left === undefined ||
    right === undefined ||
    !(
      key === "shell-browser.preferences" ||
      /\.(?:settings|layout|messages)$/.test(key)
    )
  )
    return false;
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, item]) => [name, normalize(item)]),
      );
    }
    return value;
  };
  try {
    return (
      JSON.stringify(normalize(JSON.parse(left))) ===
      JSON.stringify(normalize(JSON.parse(right)))
    );
  } catch {
    return false;
  }
}

export const configurationStorage = {
  getItem(key: string) {
    return state.cache && managed(key)
      ? (state.cache[key] ?? null)
      : localStorage.getItem(key);
  },
  setItem(key: string, value: string) {
    if (!state.cache || !managed(key)) {
      localStorage.setItem(key, value);
      return;
    }
    const previous = state.cache[key];
    if (sameConfigurationValue(key, previous, value)) return;
    state.cache[key] = value;
    enqueue(key, value);
  },
  removeItem(key: string) {
    if (!state.cache || !managed(key)) {
      localStorage.removeItem(key);
      return;
    }
    const previous = state.cache[key];
    if (previous === undefined) return;
    delete state.cache[key];
    enqueue(key, null);
  },
};
function enqueue(key: string, value: string | null) {
  const revision = ++state.revision;
  state.pending.set(key, revision);
  state.writes = state.writes
    .then(async () => {
      await invoke("save_configuration", { key, value });
      if (value === null) delete state.committed![key];
      else state.committed![key] = value;
    })
    .catch((error: unknown) => {
      state.failure = error;
      if (state.pending.get(key) === revision) {
        const committed = state.committed![key];
        if (committed === undefined) delete state.cache![key];
        else state.cache![key] = committed;
      }
      window.dispatchEvent(
        new CustomEvent("configuration-error", { detail: error }),
      );
    })
    .finally(() => {
      if (state.pending.get(key) === revision) state.pending.delete(key);
    });
}
export async function flushConfiguration() {
  await state.writes;
  if (state.failure) {
    const error = state.failure;
    state.failure = undefined;
    throw error;
  }
}
export function configurationDirectory() {
  return (
    state.directory || "~/Library/Application Support/com.shellbrowser.desktop"
  );
}
export function configurationAvatarFiles() {
  return state.avatarFiles || [];
}
export function configurationAvatarAliases() {
  return state.avatarAliases || {};
}
export function messageConfigurationPath(themeId: string) {
  return `${configurationDirectory().replace(/[\\/]$/, "")}/themes/${themeId}/messages.json`;
}
function applySnapshot(snapshot: ConfigurationSnapshot, notify: boolean) {
  const previous = state.cache || {};
  state.cache = snapshot.values;
  state.committed = { ...snapshot.values };
  state.directory = snapshot.directory;
  state.avatarFiles = snapshot.avatarFiles || [];
  state.avatarAliases = snapshot.avatarAliases || {};
  if (notify) {
    for (const key of new Set([
      ...Object.keys(previous),
      ...Object.keys(state.cache),
    ])) {
      if (!sameConfigurationValue(key, previous[key], state.cache[key])) {
        window.dispatchEvent(
          new StorageEvent("storage", {
            key,
            oldValue: previous[key] ?? null,
            newValue: state.cache[key] ?? null,
          }),
        );
      }
    }
  }
}
export async function reloadConfiguration() {
  if (!state.cache) return;
  await flushConfiguration();
  if (state.pending.size) return;
  const revision = state.revision;
  const snapshot = await invoke<ConfigurationSnapshot>("load_configuration");
  await validateSnapshot(snapshot);
  if (revision === state.revision && !state.pending.size) {
    applySnapshot(snapshot, true);
    window.dispatchEvent(new Event("configuration-loaded"));
  }
}
export function initializeConfiguration(readOnly = false) {
  if (!isTauri()) return Promise.resolve();
  return (state.initializing ||= (async () => {
    const legacy: Record<string, string> = {};
    if (!readOnly) {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && managed(key)) legacy[key] = localStorage.getItem(key)!;
      }
    }
    const snapshot = readOnly
      ? await invoke<ConfigurationSnapshot>("load_configuration")
      : await invoke<ConfigurationSnapshot>("migrate_configuration", {
          legacy,
        });
    await validateSnapshot(snapshot);
    applySnapshot(snapshot, false);
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(
        () =>
          void reloadConfiguration().catch((error: unknown) => {
            window.dispatchEvent(
              new CustomEvent("configuration-error", { detail: error }),
            );
          }),
        50,
      );
    };
    const unlisten = await listen("configuration-changed", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener(
      "pagehide",
      () => {
        clearTimeout(refreshTimer);
        unlisten();
        window.removeEventListener("focus", refresh);
      },
      { once: true },
    );
  })().catch((error: unknown) => {
    const target =
      document.querySelector<HTMLElement>(
        "#settings-window-error, #app, #conversation",
      ) || document.body;
    target.textContent = `无法读取应用配置：${String(error)}`;
    target.hidden = false;
    throw error;
  }));
}

async function validateSnapshot(snapshot: ConfigurationSnapshot) {
  const { validateConversation } = await import("./chat-messages.ts");
  for (const [key, value] of Object.entries(snapshot.values)) {
    if (!key.endsWith(".messages")) continue;
    try {
      validateConversation(JSON.parse(value));
    } catch (error) {
      throw new Error(`消息配置无效：${key}：${String(error)}`, {
        cause: error,
      });
    }
  }
}

export async function openMessageConfiguration(themeId: string) {
  if (!isTauri()) throw new Error("请在桌面应用中打开配置文件");
  await flushConfiguration();
  await invoke("open_message_configuration", { themeId });
}
