import type { ThemeDefinition } from "../types.ts";
import { resolveAvatarSource } from "../avatar-source.ts";
import { addressForm, escapeHtml, icon } from "./shared.ts";
import { minutesAgo, timeMarkup, refreshTimes } from "../time.ts";
import { getSelfAvatar } from "../self-avatar.ts";
import {
  getConversation,
  messageKey,
  activeMessages,
  sessionViews,
} from "../chat-messages.ts";
import { getPluginSettings } from "./settings-store.ts";

export function createThemeContext(theme: ThemeDefinition) {
  const asset = (path: string) =>
    theme.asset ? theme.asset(path) : `/${path.replace(/^\//, "")}`;
  const conversation = getConversation(
    theme.defaultMessages,
    theme.defaultContacts,
    messageKey(theme),
  );
  return {
    themeId: theme.id,
    sdk: {
      escapeHtml,
      icon,
      addressForm,
      minutesAgo,
      timeMarkup,
      refreshTimes,
      asset,
      avatar: (source: string, fallback?: string) =>
        resolveAvatarSource(source, asset, { fallback }),
      settingsButton: ({ className = "", icon: name = "settings" } = {}) =>
        `<div data-ui="settings-button" data-class="${escapeHtml(className)}" data-icon="${escapeHtml(name)}"></div>`,
      bookmarksButton: ({ className = "", icon: name = "smile" } = {}) =>
        `<span data-ui="bookmarks-button" data-class="${escapeHtml(className)}">${icon(name)}</span>`,
      browserMenuButton: ({ className = "", icon: name = "more" } = {}) =>
        `<span data-ui="browser-menu" data-class="${escapeHtml(className)}">${icon(name)}</span>`,
    },
    avatar: getSelfAvatar(),
    messages: activeMessages(conversation),
    users: conversation.users,
    sessions: sessionViews(conversation),
    contacts: sessionViews(conversation),
    settings: getPluginSettings(theme),
  };
}
