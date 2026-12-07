import { resolveAvatarSource } from "../avatar-source.js";
import { addressForm, escapeHtml, icon } from "./shared.js";
import { minutesAgo, timeMarkup, refreshTimes } from "../time.js";
import { getSelfAvatar } from "../self-avatar.js";
import { getConversation, messageKey } from "../chat-messages.js";
import { getPluginSettings } from "./settings-store.js";

export function createThemeContext(theme) {
  const asset = (path) =>
    theme.asset ? theme.asset(path) : `/${path.replace(/^\//, "")}`;
  const conversation = getConversation(
    theme.defaultMessages,
    theme.defaultContacts,
    messageKey(theme),
  );
  return {
    sdk: {
      escapeHtml,
      icon,
      addressForm,
      minutesAgo,
      timeMarkup,
      refreshTimes,
      asset,
      avatar: (source) => resolveAvatarSource(source, asset),
      settingsButton: ({ className = "", icon: name = "settings" } = {}) =>
        `<div data-ui="settings-button" data-class="${escapeHtml(className)}" data-icon="${escapeHtml(name)}"></div>`,
      bookmarksButton: ({ className = "", icon: name = "smile" } = {}) =>
        `<span data-ui="bookmarks-button" data-class="${escapeHtml(className)}">${icon(name)}</span>`,
      browserMenuButton: ({ className = "", icon: name = "more" } = {}) =>
        `<span data-ui="browser-menu" data-class="${escapeHtml(className)}">${icon(name)}</span>`,
    },
    avatar: getSelfAvatar(
      theme.defaultAvatar ? asset(theme.defaultAvatar) : undefined,
    ),
    messages: conversation.messages,
    contacts: conversation.contacts,
    settings: getPluginSettings(theme),
  };
}
