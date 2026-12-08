import { isTauri } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import type { Appearance } from "../appearance.ts";
import type { Conversation, OpenMode, UserAgentMode } from "../types.ts";

export interface SettingsState {
  hideCurrentUrl: boolean;
  bookmarkRevision: number;
  themeId: string;
  appearance: Appearance;
  userAgent: UserAgentMode;
  customUserAgent: string;
  openMode: OpenMode;
  currentUrl: string;
}
export interface SettingsActions {
  hideCurrentUrl: boolean;
  snapshot: undefined;
  theme: string;
  appearance: Appearance;
  userAgent: { mode: UserAgentMode; custom: string };
  openMode: OpenMode;
  avatar: string | null;
  messages: { themeId: string; value: Conversation | null };
  plugins: undefined;
  pluginSettings: { themeId: string; key: string; value: unknown };
  siteSettings: undefined;
  bookmarksChanged: undefined;
  bookmarkNavigate: string;
}
export type SettingsRequest = {
  [K in keyof SettingsActions]: {
    id: string;
    action: K;
    payload: SettingsActions[K];
  };
}[keyof SettingsActions];
export interface SettingsResponse {
  id?: string;
  state?: SettingsState;
  error?: string;
  category?: string;
}

export async function createSettingsChannel(
  side: "shell" | "settings",
  receive: (message: SettingsRequest | SettingsResponse) => void,
) {
  const incoming = side === "shell" ? "settings-request" : "settings-response";
  const outgoing = side === "shell" ? "settings-response" : "settings-request";
  if (isTauri()) {
    const stop = await listen<SettingsRequest | SettingsResponse>(
      incoming,
      (event) => receive(event.payload),
    );
    return {
      send: (message: SettingsRequest | SettingsResponse) =>
        emitTo(side === "shell" ? "settings" : "shell", outgoing, message),
      close: stop,
    };
  }
  const channel = new BroadcastChannel("shellbro-settings");
  channel.onmessage = (event) => {
    if (event.data.type === incoming) receive(event.data.message);
  };
  return {
    send: async (message: SettingsRequest | SettingsResponse) =>
      channel.postMessage({ type: outgoing, message }),
    close: () => channel.close(),
  };
}
