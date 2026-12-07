import { addressSettings } from "../address-settings.js";
import data from "./data.js";
import "./theme.css";
import referenceIcons from "./reference-icons.js";
import { shuffleContactNodes } from "./contact-order.js";
import { mountWechatShell } from "./layout.js";

function avatar(file, esc, resolve, sourceOverride) {
  const self = !!sourceOverride;
  const source = sourceOverride || resolve(file);
  return `<img class="avatar" ${self ? "data-self-avatar" : ""} src="${esc(source)}" alt="" />`;
}

function referenceIcon(sdk, name) {
  const reference = referenceIcons[name];
  return reference
    ? `<img class="icon reference-icon" src="${sdk.asset(`ui-icons/${reference.file}`)}" style="width:${reference.width}px;height:${reference.height}px" alt="" aria-hidden="true" />`
    : sdk.icon(name);
}

function renderContacts(sdk, contacts) {
  const { escapeHtml: esc, minutesAgo, timeMarkup } = sdk;
  return contacts
    .map(
      (
        contact,
      ) => `<div class="wc-contact ${contact.pinned ? "pinned" : ""} ${contact.active ? "selected" : ""}" data-contact-id="${esc(contact.id)}">
    <div class="contact-avatar">${contact.icon ? `<img class="avatar" src="${sdk.asset(`avatars/${contact.icon}.svg`)}" alt="" />` : avatar(contact.avatar, esc, sdk.avatar)}${contact.unread ? '<i class="unread-dot"></i>' : ""}</div>
    <div class="contact-copy"><div class="contact-heading"><span>${esc(contact.name)}</span>${timeMarkup(minutesAgo(contact.minutesAgo), "", true)}</div><div class="contact-preview"><span>${esc(contact.preview)}</span>${contact.muted ? referenceIcon(sdk, "mute") : ""}</div></div>
  </div>`,
    )
    .join("");
}

function currentContact(contacts) {
  return (
    contacts.find((contact) => contact.active) || contacts[0] || data.current
  );
}

export default {
  apiVersion: 1,
  version: "1.0.0",
  entry: "plugin.js",
  styles: [],
  features: ["avatar", "messages"],
  settings: addressSettings,
  defaultMessages: data.messages,
  defaultContacts: data.contacts,
  defaultAvatar: "avatars/self.jpg",
  id: "wechat",
  name: "微信",
  data,
  mountShell: mountWechatShell,
  onMessagesChanged({ root, context }) {
    const list = root.querySelector(".wc-contact-list");
    if (list) list.innerHTML = renderContacts(context.sdk, context.contacts);
    const heading = root.querySelector(".wc-header h1");
    if (heading) heading.textContent = currentContact(context.contacts).name;
    shuffleContactNodes(root);
  },
  renderShell({ sdk, contacts, avatar: selfAvatar }) {
    const { addressForm, escapeHtml: esc, minutesAgo, timeMarkup } = sdk;
    const icon = (name) => referenceIcon(sdk, name);
    const current = currentContact(contacts);
    return `<div class="wechat-shell">
      <aside class="wc-rail">
        <div class="window-drag" data-tauri-drag-region></div>
        <div class="wc-self">${avatar(data.self.avatar, esc, sdk.avatar, selfAvatar)}</div>
        <div class="wc-nav"><span class="active">${icon("wechat-chat")}</span><span>${icon("wechat-contacts")}</span><span>${icon("cube")}</span><span>${icon("compass")}</span></div>
        <div class="wc-rail-bottom"><span>${icon("phone")}</span>${sdk.settingsButton({ className: "wc-settings", icon: "menu" })}</div>
      </aside>
      <aside class="wc-contacts">
        <div class="wc-search" data-tauri-drag-region><div>${icon("search")}<span>搜索</span></div>${icon("plus")}</div>
        <div class="wc-contact-list">${renderContacts(sdk, contacts)}</div>
      </aside>
      <div id="contact-splitter" role="separator" aria-label="会话列表宽度" aria-orientation="vertical" aria-valuemin="220" aria-valuemax="420" tabindex="0"></div>
      <main class="wc-chat">
        <header class="wc-header" data-tauri-drag-region><h1>${esc(current.name)}</h1><div class="wc-header-tools"><span class="wc-session-tools">${icon("chat-history")}${icon("down")}</span><span class="wc-call">${icon("wechat-call")}</span><span class="wc-more" data-ui="browser-menu" data-class="wc-tool-button">${icon("more")}</span></div></header>
        <div data-browser-slot></div>
        <footer class="wc-composer">
          ${addressForm()}
          <div class="wc-composer-bottom"><div class="wc-compose-tools"><span data-ui="bookmarks-button" data-class="wc-tool-button">${icon("smile")}</span>${["cube", "folder", "scissors", "mic"].map((name) => icon(name)).join("")}</div><div class="wc-compose-right">${icon("voice")}<span class="wc-send" aria-disabled="true">发送</span></div></div>
        </footer>
      </main>
    </div>`;
  },
  renderStart({ sdk, messages, contacts, avatar: selfAvatar }) {
    const { escapeHtml: esc, minutesAgo, timeMarkup } = sdk;
    const current = currentContact(contacts);
    let previousTime;
    return `<div class="wc-messages">${messages
      .map((message) => {
        const timestamp = minutesAgo(message.minutesAgo);
        const showTime =
          previousTime === undefined || timestamp - previousTime >= 5 * 60_000;
        previousTime = timestamp;
        const outgoing = message.direction === "outgoing";
        const content = `<div class="wc-bubble">${esc(message.text)}</div>`;
        return `${showTime ? timeMarkup(timestamp, "wc-time") : ""}<div class="wc-message ${outgoing ? "outgoing" : "incoming"}">${avatar(outgoing ? data.self.avatar : current.icon ? `${current.icon}.svg` : current.avatar || data.current.avatar, esc, sdk.avatar, outgoing ? selfAvatar : undefined)}${content}</div>`;
      })
      .join("")}</div>`;
  },
};
