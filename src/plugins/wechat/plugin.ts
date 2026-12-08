import { mountAvatarFallbacks } from "../../avatar-source.ts";
import { generatedAvatar } from "../../generated-avatar.ts";
import type { Contact, ThemeContext } from "../../types.ts";
import {
  displayMessages,
  validateConversation,
  isGroupSession,
  resolveMessageSender,
} from "../../chat-messages.ts";
import type { ThemeDefinition } from "../../types.ts";
import data from "./data.ts";
import "./theme.css";
import referenceIcons from "./reference-icons.ts";
import { mountContactRefresh, timedContacts } from "../contact-order.ts";
import { mountWechatShell } from "./layout.ts";
import { sidebarIcon } from "./sidebar-icons.ts";

function avatar(
  file: string | undefined,
  esc: (value: unknown) => string,
  resolve: (source: string, fallback?: string) => string,
  sourceOverride?: string,
  fallbackName = "我",
) {
  const self = !!sourceOverride;
  const source =
    sourceOverride ||
    (file
      ? resolve(file, generatedAvatar(fallbackName))
      : generatedAvatar(fallbackName));
  return `<img class="avatar" ${self ? "data-self-avatar" : ""} src="${esc(source)}" data-avatar-fallback="${esc(generatedAvatar(fallbackName))}" alt="${esc(fallbackName)}" />`;
}

function referenceIcon(sdk: ThemeContext["sdk"], name: string) {
  const reference = (
    referenceIcons as Record<
      string,
      { file: string; width: number; height: number }
    >
  )[name];
  return reference
    ? `<img class="icon reference-icon" src="${sdk.asset(`ui-icons/${reference.file}`)}" style="width:${reference.width}px;height:${reference.height}px" alt="" aria-hidden="true" />`
    : sdk.icon(name);
}

function renderContacts(context: ThemeContext, root?: HTMLElement) {
  const { sdk } = context;
  const { escapeHtml: esc, timeMarkup } = sdk;
  return timedContacts(context, root)
    .map(
      (
        contact,
      ) => `<div class="wc-contact ${contact.pinned ? "pinned" : ""} ${contact.active ? "selected" : ""}" data-contact-id="${esc(contact.id)}" role="button" tabindex="0" aria-pressed="${contact.active === true}">
    <div class="contact-avatar">${avatar(contact.icon ? `${contact.icon}.svg` : contact.avatar, esc, sdk.avatar, undefined, contact.name)}</div>
    <div class="contact-copy"><div class="contact-heading"><span>${esc(contact.name)}</span>${timeMarkup(contact.timestamp, "", true)}</div><div class="contact-preview"><span>${esc(contact.preview)}</span></div></div>
  </div>`,
    )
    .join("");
}

function updateContactList(root: HTMLElement, context: ThemeContext) {
  const list = root.querySelector(".wc-contact-list");
  if (list) list.innerHTML = renderContacts(context, root);
}

function currentContact(
  contacts: Contact[],
): Partial<Contact> & { name: string } {
  return (
    contacts.find((contact) => contact.active) ||
    contacts[0] || { name: "消息", avatar: undefined, icon: undefined }
  );
}

const defaults = validateConversation(data);

export default {
  apiVersion: 1,
  version: "1.0.0",
  entry: "plugin.js",
  styles: [],
  features: ["avatar", "messages"],
  settings: [],
  defaultConversation: defaults,
  asset: (file: string) =>
    file.startsWith("avatars/")
      ? `/theme-avatars/wechat/${file.slice("avatars/".length)}`
      : `/${file}`,
  id: "wechat",
  name: "微信",
  data,
  mountShell(options) {
    const cleanupAvatars = mountAvatarFallbacks(options.root);
    const cleanupLayout = mountWechatShell(options);
    const cleanupRefresh = mountContactRefresh(options, updateContactList);
    return () => {
      cleanupAvatars();
      cleanupLayout();
      cleanupRefresh();
    };
  },
  mountStart({ root }) {
    return mountAvatarFallbacks(root);
  },
  onMessagesChanged({ root, context }) {
    updateContactList(root, context);
    const heading = root.querySelector(".wc-header h1");
    if (heading) heading.textContent = currentContact(context.contacts).name;
  },
  renderShell(context) {
    const { sdk, contacts, avatar: selfAvatar } = context;
    const { addressForm, escapeHtml: esc } = sdk;
    const icon = (name: string) => referenceIcon(sdk, name);
    const current = currentContact(contacts);
    return `<div class="wechat-shell">
      <aside class="wc-rail">
        <div class="window-drag" data-tauri-drag-region></div>
        <button class="wc-self" type="button" aria-label="打开设置" title="设置">${avatar(undefined, esc, sdk.avatar, selfAvatar)}</button>
        <div class="wc-nav"><span class="active">${sidebarIcon("chat")}</span><span>${sidebarIcon("contacts")}</span><span>${sidebarIcon("cube")}</span><span>${sidebarIcon("compass")}</span></div>
        <div class="wc-rail-bottom"><span>${icon("phone")}</span>${sdk.settingsButton({ className: "wc-settings", icon: "menu" })}</div>
      </aside>
      <aside class="wc-contacts">
        <div class="wc-search" data-tauri-drag-region><div>${icon("search")}<span>搜索</span></div>${icon("plus")}</div>
        <div class="wc-contact-list">${renderContacts(context)}</div>
      </aside>
      <div id="contact-splitter" role="separator" aria-label="会话列表宽度" aria-orientation="vertical" aria-valuemin="220" aria-valuemax="420" tabindex="0"></div>
      <main class="wc-chat">
        <header class="wc-header" data-tauri-drag-region><h1>${esc(current.name)}</h1><div class="wc-header-tools"><span class="wc-session-tools">${icon("chat-history")}${icon("down")}</span><span class="wc-call">${icon("wechat-call")}</span><span class="wc-more" data-ui="browser-menu" data-class="wc-tool-button">${icon("more")}</span></div></header>
        <div data-browser-slot></div>
        <footer class="wc-composer">
          ${addressForm()}
          <div class="wc-composer-bottom"><div class="wc-compose-tools"><span data-ui="bookmarks-button" data-class="wc-tool-button">${icon("smile")}</span>${["cube", "folder", "scissors", "mic"].map((name) => icon(name)).join("")}</div><div class="wc-compose-right">${icon("voice")}<button class="wc-send" data-send-button type="submit" form="address-form" disabled>发送</button></div></div>
        </footer>
      </main>
    </div>`;
  },
  renderStart({ sdk, messages, contacts, users, avatar: selfAvatar }) {
    const { escapeHtml: esc, minutesAgo, timeMarkup } = sdk;
    const current = currentContact(contacts);
    const group = isGroupSession(current);
    let previousTime: number | undefined;
    return `<div class="wc-messages" data-group-chat="${group}">${displayMessages(
      messages,
    )
      .map((message) => {
        const timestamp = minutesAgo(message.minutesAgo);
        const showTime =
          previousTime === undefined || timestamp - previousTime >= 5 * 60_000;
        previousTime = timestamp;
        const outgoing = message.direction === "outgoing";
        const sender = resolveMessageSender(users, current, message);
        const content = `<div class="wc-bubble">${esc(message.text)}</div>`;
        const name =
          group && !outgoing && message.senderId
            ? `<div class="wc-sender-name">${esc(sender.name)}</div>`
            : "";
        return `${showTime ? timeMarkup(timestamp, "wc-time") : ""}<div class="wc-message ${outgoing ? "outgoing" : "incoming"}"${message.senderId ? ` data-sender-id="${esc(message.senderId)}"` : ""}>${avatar(outgoing ? undefined : group ? sender.avatar : current.icon ? `${current.icon}.svg` : current.avatar, esc, sdk.avatar, outgoing ? selfAvatar : undefined, outgoing ? "我" : group ? sender.name : current.name)}${group ? `<div class="wc-message-content">${name}${content}</div>` : content}</div>`;
      })
      .join("")}</div>`;
  },
} satisfies ThemeDefinition;
