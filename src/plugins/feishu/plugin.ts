import { mountContactRefresh, timedContacts } from "../contact-order.ts";
import type { Contact, ThemeContext, ThemeDefinition } from "../../types.ts";
import {
  displayMessages,
  validateConversation,
  isGroupSession,
  resolveMessageSender,
} from "../../chat-messages.ts";
import { feishuSettings } from "./settings.ts";
import { appearance, colorMode } from "./appearance.ts";
import { mountFeishuShell, panelDefinitions } from "./layout.ts";
import { feishuIcon } from "./icons.ts";
import data from "./data.ts";
import {
  renderFeishuAvatar as avatar,
  mountAvatarFallbacks,
} from "./avatar.ts";
import { mountFeishuComposer } from "./composer.ts";
import { getInputPlaceholder } from "./placeholder.ts";
import "./theme.css";

const currentContact = (
  contacts: Contact[],
): Partial<Contact> & { name: string } =>
  contacts.find((contact) => contact.active) || contacts[0] || { name: "消息" };
function updatePlaceholder(root: HTMLElement, context: ThemeContext) {
  const address = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    "#address",
  );
  if (address)
    address.placeholder = getInputPlaceholder(
      context.settings.inputPlaceholder,
      currentContact(context.contacts).name,
    );
}
function botBadge(contact: Contact) {
  return contact.isBot === true
    ? '<small class="fs-bot-badge">机器人</small>'
    : "";
}
function renderPinnedContacts(sdk: ThemeContext["sdk"], contacts: Contact[]) {
  const esc = sdk.escapeHtml;
  return contacts
    .filter((contact) => contact.pinned)
    .map(
      (contact) =>
        `<div class="fs-pinned-person ${contact.active ? "selected" : ""}" data-contact-id="${esc(contact.id)}" role="button" tabindex="0" aria-pressed="${contact.active === true}"><div class="fs-contact-avatar">${avatar(sdk, contact)}</div><div class="fs-pinned-copy"><span>${esc(contact.name)}</span></div></div>`,
    )
    .join("");
}
function renderContacts(
  sdk: ThemeContext["sdk"],
  contacts: ReturnType<typeof timedContacts>,
) {
  const esc = sdk.escapeHtml;
  return contacts
    .map(
      (contact) =>
        `<div class="fs-contact ${contact.active ? "selected" : ""}" data-contact-id="${esc(contact.id)}" role="button" tabindex="0" aria-pressed="${contact.active === true}"><div class="fs-contact-avatar">${avatar(sdk, contact)}</div><div class="fs-contact-copy"><div class="fs-contact-heading"><span>${esc(contact.name)}</span>${botBadge(contact)}${sdk.timeMarkup(contact.timestamp, "", true)}</div><div class="fs-preview"><span>${esc(contact.preview)}</span></div></div></div>`,
    )
    .join("");
}
function updateContactLists(root: HTMLElement, context: ThemeContext) {
  const contacts = timedContacts(context, root);
  root.querySelector(".fs-pinned-list")!.innerHTML = renderPinnedContacts(
    context.sdk,
    contacts,
  );
  root.querySelector(".fs-contact-list")!.innerHTML = renderContacts(
    context.sdk,
    contacts,
  );
}

function toggle(
  sdk: ThemeContext["sdk"],
  name: Exclude<keyof typeof panelDefinitions, "contacts">,
) {
  return `<button class="fs-icon-button fs-toggle" data-panel="${name}" aria-label="展开或收起${panelDefinitions[name].label}" aria-controls="fs-${name}" aria-expanded="true"><span class="fs-panel-toggle-icon">${feishuIcon(sdk, "collapse")}</span></button>`;
}
function splitter(name: keyof typeof panelDefinitions) {
  const { min, max, compact, label } = panelDefinitions[name];
  return `<div class="fs-splitter" data-resize="${name}" role="separator" tabindex="0" aria-label="${label}宽度" aria-orientation="vertical" aria-valuemin="${name === "contacts" ? min : compact}" aria-valuemax="${max}" title="拖动调整${label}宽度；${name === "contacts" ? "" : "Enter 收起或展开；"}方向键调整（${min}–${max}）"></div>`;
}
const defaults = validateConversation(data);

export default {
  apiVersion: 1,
  version: "1.0.0",
  entry: "plugin.js",
  styles: [],
  id: "feishu",
  name: "飞书",
  features: ["avatar", "messages"],
  defaultConversation: defaults,
  asset: (file: string) =>
    file.startsWith("avatars/")
      ? `/theme-avatars/feishu/${file.slice("avatars/".length)}`
      : `/${file}`,
  settings: feishuSettings,
  mountShell(options) {
    const { root, context } = options;
    const settingsIcon = root.querySelector("#open-settings > span");
    if (settingsIcon)
      settingsIcon.innerHTML = `<span class="fs-create-expanded">${feishuIcon(context.sdk, "plus")}</span><span class="fs-create-compact">${feishuIcon(context.sdk, "add")}</span>`;
    root.querySelector("#open-settings")?.setAttribute("aria-label", "创建");
    root.querySelector("#open-settings")?.setAttribute("title", "创建");
    updatePlaceholder(root, context);
    const cleanupAvatars = mountAvatarFallbacks(root);
    const cleanupLayout = mountFeishuShell(options);
    mountFeishuComposer(options);
    const cleanupRefresh = mountContactRefresh(options, updateContactLists);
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
    updatePlaceholder(root, context);
    updateContactLists(root, context);
    root.querySelector(".fs-chat-person")!.innerHTML =
      `${avatar(context.sdk, currentContact(context.contacts))}<h1>${context.sdk.escapeHtml(currentContact(context.contacts).name)}</h1>`;
  },
  renderShell(context: ThemeContext) {
    const { sdk, settings, contacts, avatar: self } = context;
    const displayedContacts = timedContacts(context);
    const icon = (name: string) => feishuIcon(sdk, name);
    const nav = [
      ["app-message", "消息"],
      ["app-calendar", "日历"],
      ["app-mail", "邮箱"],
      ["video", "视频会议"],
      ["app-document", "云文档"],
      ["bitable", "多维表格"],
      ["contacts", "通讯录"],
      ["favorite", "收藏"],
      ["wiki", "知识库"],
      ["approval", "审批"],
      ["task", "任务"],
      ["workplace", "工作台"],
    ];
    const groups = [
      ["message", "消息"],
      ["unread", "未读"],
      ["muted", "免打扰"],
      ["flag", "标记"],
      ["at", "@我"],
      ["tag", "标签"],
      ["person", "单聊"],
      ["group", "群组"],
      ["robot-filter", "机器人"],
      ["helpdesk", "服务台"],
      ["topic-group", "话题群"],
      ["document", "云文档"],
      ["topic", "话题"],
      ["check", "已完成"],
    ];
    return `<div class="feishu-shell" data-color-mode="${colorMode(settings)}" style="${appearance(settings)}">
      <aside class="fs-sidebar" id="fs-sidebar"><div class="window-drag" data-tauri-drag-region></div><div class="fs-profile"><button class="fs-profile-avatar" data-open-settings type="button" aria-label="头像" title="打开设置">${avatar(sdk, {}, self)}</button></div><button class="fs-search" data-open-settings type="button" aria-label="搜索" title="打开设置">${icon("search")}<span>搜索 (⌘+K)</span></button><div class="fs-creation" aria-label="创建区">${sdk.settingsButton({ className: "fs-create-action" })}</div><nav class="fs-apps" aria-label="应用">${nav.map(([name, label], index) => `<button type="button" disabled class="fs-nav-item ${index === 0 ? "active" : ""}" aria-label="${label}" title="${label}">${index === 0 ? '<span class="fs-message-logo">' + icon(name) + "</span>" : name === "assistant-avatar" ? avatar(sdk, { avatar: "colleague.jpg" }) : icon(name)}<span>${label}</span></button>`).join("")}</nav></aside>
      ${splitter("sidebar")}
      <aside class="fs-groups" id="fs-groups"><header class="fs-panel-header" data-tauri-drag-region>${toggle(sdk, "groups")}<h2>分组</h2><button class="fs-icon-button fs-group-settings" data-open-settings type="button" aria-label="分组设置">${icon("settings")}</button></header><nav aria-label="消息分组">${groups.map(([name, label], index) => `<button type="button" disabled class="fs-group ${index === 0 ? "active" : ""}" aria-label="${label}">${icon(name)}<span>${label}</span></button>`).join("")}</nav></aside>
      ${splitter("groups")}
      <aside class="fs-contacts" id="fs-contacts"><header class="fs-panel-header" data-tauri-drag-region><h2>消息</h2></header><div class="fs-pinned-list">${renderPinnedContacts(sdk, displayedContacts)}</div><div class="fs-contact-list">${renderContacts(sdk, displayedContacts)}</div></aside>
      ${splitter("contacts")}
      <main class="fs-chat"><header class="fs-chat-header" data-tauri-drag-region><div class="fs-chat-person">${avatar(sdk, currentContact(contacts))}<h1>${sdk.escapeHtml(currentContact(contacts).name)}</h1></div><div class="fs-header-tools"><button class="fs-icon-button fs-header-search" type="button" disabled aria-label="聊天搜索" title="聊天搜索">${icon("chat-search")}</button>${icon("call")}${icon("member-add")}${icon("calendar")}<span data-ui="browser-menu" data-class="fs-icon-button">${icon("more")}</span></div></header><div data-browser-slot></div><footer class="fs-composer-wrap"><div class="fs-composer">${sdk.addressForm().replace('data-ui="address"', 'data-ui="address" data-multiline="true"')}<div class="fs-compose-tools"><span class="fs-compose-tool" data-no-tooltip data-ui="bookmarks-button" data-class="fs-icon-button">${icon("text")}</span><span class="fs-compose-tool" data-no-tooltip data-ui="bookmarks-button" data-class="fs-icon-button">${icon("emoji")}</span><span class="fs-compose-tool">${icon("at")}</span><span class="fs-compose-tool fs-screenshot-tool">${icon("scissors")}<span class="fs-tool-chevron">${icon("down")}</span></span><span class="fs-compose-tool">${icon("plus")}</span><div class="fs-send-group"><button class="fs-send-icon" data-send-button type="submit" form="address-form" disabled aria-label="发送">${icon("send")}</button><span class="fs-send-divider"></span><button class="fs-send-secondary" data-send-button type="submit" form="address-form" disabled aria-label="定时消息">${icon("down")}</button></div></div></div><div class="fs-composer-hint" data-ui="address-hint">Shift + Enter 换行</div></footer></main>
    </div>`;
  },
  renderStart({ sdk, settings, messages, contacts, users, avatar: self }) {
    let previousTime: number | undefined;
    const contact = currentContact(contacts);
    const group = isGroupSession(contact);
    return `<div class="fs-messages" data-group-chat="${group}" data-message-alignment="${settings.conversationAlignment === "right" ? "right" : "left"}" style="${appearance(settings)}">${displayMessages(
      messages,
    )
      .map((message) => {
        const timestamp = sdk.minutesAgo(message.minutesAgo);
        const showTime =
          previousTime === undefined || timestamp - previousTime >= 5 * 60_000;
        previousTime = timestamp;
        const outgoing = message.direction === "outgoing";
        const sender = resolveMessageSender(users, contact, message);
        const name =
          group && !outgoing && message.senderId
            ? `<div class="fs-sender-name">${sdk.escapeHtml(sender.name)}</div>`
            : "";
        const bubble = `<div class="fs-bubble">${sdk.escapeHtml(message.text)}</div>`;
        return `${showTime ? sdk.timeMarkup(timestamp, "fs-time") : ""}<div class="fs-message ${outgoing ? "outgoing" : "incoming"}"${message.senderId ? ` data-sender-id="${sdk.escapeHtml(message.senderId)}"` : ""}>${avatar(sdk, outgoing ? {} : group ? sender : contact, outgoing ? self : undefined)}${group ? `<div class="fs-message-content">${name}${bubble}</div>` : bubble}</div>`;
      })
      .join("")}</div>`;
  },
} satisfies ThemeDefinition;
