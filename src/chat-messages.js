import { parseAvatarSource } from "./avatar-source.js";
export const MESSAGES_KEY = "shell-browser.wechat.messages";
export const messageKey = (theme) =>
  theme.id === "wechat"
    ? MESSAGES_KEY
    : `shell-browser.plugin.${theme.id}.messages`;

export function validateMessages(value) {
  if (!Array.isArray(value))
    throw new Error(
      'messages 必须是消息数组，例如 [{"direction":"incoming","text":"你好"}]',
    );
  if (value.length > 1000) throw new Error("最多支持 1000 条消息");
  let previous = Infinity;
  return value.map((message, index) => {
    const prefix = `第 ${index + 1} 条消息`;
    if (!message || typeof message !== "object" || Array.isArray(message))
      throw new Error(`${prefix}必须是对象`);
    if (!["incoming", "outgoing"].includes(message.direction))
      throw new Error(`${prefix}的 direction 必须是 incoming 或 outgoing`);
    if (typeof message.text !== "string" || !message.text.trim())
      throw new Error(`${prefix}的 text 必须是非空文字`);
    if (message.text.length > 10000)
      throw new Error(`${prefix}的文字不能超过 10000 字`);
    const minutesAgo = message.minutesAgo ?? value.length - index + 1;
    if (
      typeof minutesAgo !== "number" ||
      !Number.isFinite(minutesAgo) ||
      minutesAgo < 0 ||
      minutesAgo > 525600
    )
      throw new Error(`${prefix}的 minutesAgo 必须是 0 到 525600 的数字`);
    if (minutesAgo > previous)
      throw new Error(`${prefix}的时间早于上一条，请按从旧到新的顺序排列`);
    previous = minutesAgo;
    return { direction: message.direction, text: message.text, minutesAgo };
  });
}

export function parseMessages(json) {
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("JSON 格式不正确，请检查引号、逗号和括号");
  }
  return validateMessages(value);
}

export function validateContacts(value, defaults = []) {
  if (!Array.isArray(value)) throw new Error("contacts 必须是会话列表数组");
  if (value.length > 200) throw new Error("最多支持 200 个会话");
  const ids = new Set();
  let active = 0;
  const contacts = value.map((contact, index) => {
    const prefix = `第 ${index + 1} 个会话`;
    if (!contact || typeof contact !== "object" || Array.isArray(contact))
      throw new Error(`${prefix}必须是对象`);
    if (
      typeof contact.name !== "string" ||
      !contact.name.trim() ||
      contact.name.length > 100
    )
      throw new Error(`${prefix}的 name 必须是非空名称，最多 100 字`);
    if (
      contact.preview !== undefined &&
      (typeof contact.preview !== "string" || contact.preview.length > 10000)
    )
      throw new Error(`${prefix}的 preview 必须是文字`);
    const id = contact.id ?? `contact-${index + 1}`;
    if (
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
      ids.has(id)
    )
      throw new Error(`${prefix}的 id 不正确或重复`);
    ids.add(id);
    const minutesAgo = contact.minutesAgo ?? index * 5 + 1;
    if (
      typeof minutesAgo !== "number" ||
      !Number.isFinite(minutesAgo) ||
      minutesAgo < 0 ||
      minutesAgo > 525600
    )
      throw new Error(`${prefix}的 minutesAgo 必须是 0 到 525600 的数字`);
    for (const field of ["pinned", "active", "unread", "muted"]) {
      if (contact[field] !== undefined && typeof contact[field] !== "boolean")
        throw new Error(`${prefix}的 ${field} 必须是 true 或 false`);
    }
    if (contact.active) active += 1;
    const icon = contact.icon;
    let avatar =
      contact.avatar ??
      (icon ? undefined : defaults[index]?.avatar || "self.jpg");
    if (avatar !== undefined) {
      try {
        avatar = parseAvatarSource(avatar).value;
      } catch (error) {
        throw new Error(`${prefix}的 ${error.message}`);
      }
    }
    if (
      icon !== undefined &&
      (typeof icon !== "string" || !/^[a-z][a-z0-9-]*$/.test(icon))
    )
      throw new Error(`${prefix}的 icon 不正确`);
    return {
      id,
      name: contact.name,
      ...(avatar ? { avatar } : {}),
      ...(icon ? { icon } : {}),
      preview: contact.preview ?? "",
      minutesAgo,
      pinned: contact.pinned ?? false,
      active: contact.active ?? false,
      unread: contact.unread ?? false,
      muted: contact.muted ?? false,
    };
  });
  if (active > 1) throw new Error("会话列表只能有一个 active 为 true 的会话");
  if (!active && contacts.length)
    (contacts.find((contact) => !contact.pinned) || contacts[0]).active = true;
  return contacts;
}

export function validateConversation(value, defaultContacts = []) {
  if (Array.isArray(value)) {
    const messages = validateMessages(value);
    const contacts = validateContacts(defaultContacts);
    const selected = contacts.find((contact) => contact.active);
    const latest = messages.at(-1);
    if (selected) {
      selected.preview = latest?.text ?? "";
      if (latest) selected.minutesAgo = latest.minutesAgo;
    }
    return { contacts, messages };
  }
  if (!value || typeof value !== "object")
    throw new Error("消息 JSON 必须包含 contacts 和 messages");
  return {
    contacts: validateContacts(value.contacts, defaultContacts),
    messages: validateMessages(value.messages),
  };
}

export function parseConversation(json, defaultContacts = []) {
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("JSON 格式不正确，请检查引号、逗号和括号");
  }
  return validateConversation(value, defaultContacts);
}

export function getConversation(
  defaults = [],
  defaultContacts = [],
  key = MESSAGES_KEY,
) {
  const saved = localStorage.getItem(key);
  if (saved !== null) {
    try {
      return parseConversation(saved, defaultContacts);
    } catch {
      /* Use defaults if saved data is malformed. */
    }
  }
  return validateConversation({
    contacts: defaultContacts,
    messages: defaults,
  });
}

export function getMessages(defaults = [], key = MESSAGES_KEY) {
  return getConversation(defaults, [], key).messages;
}

// Keep array-only plugins compatible, while the settings editor saves the full conversation.
export function saveMessages(value, key = MESSAGES_KEY) {
  if (value === null) localStorage.removeItem(key);
  else {
    const existing = localStorage.getItem(key);
    let contacts;
    try {
      contacts = JSON.parse(existing)?.contacts;
    } catch {}
    localStorage.setItem(
      key,
      JSON.stringify(
        contacts
          ? validateConversation({ contacts, messages: value })
          : validateMessages(value),
      ),
    );
  }
}
export function saveConversation(
  value,
  key = MESSAGES_KEY,
  defaultContacts = [],
) {
  if (value === null) localStorage.removeItem(key);
  else
    localStorage.setItem(
      key,
      JSON.stringify(validateConversation(value, defaultContacts)),
    );
}

export function getMessageDraft(
  defaults = [],
  key = MESSAGES_KEY,
  defaultContacts = [],
) {
  const saved = localStorage.getItem(`${key}.draft`);
  if (saved !== null) {
    try {
      const value = JSON.parse(saved);
      return Array.isArray(value)
        ? JSON.stringify(validateConversation(value, defaultContacts), null, 2)
        : saved;
    } catch {
      return saved;
    }
  }
  return JSON.stringify(
    getConversation(defaults, defaultContacts, key),
    null,
    2,
  );
}
export function saveMessageDraft(value, key = MESSAGES_KEY) {
  localStorage.setItem(`${key}.draft`, value);
}
