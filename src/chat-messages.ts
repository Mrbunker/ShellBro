import { configurationStorage } from "./config-store.ts";
import type { ChatUser, Contact, Conversation, Message } from "./types.ts";
import { parseAvatarSource } from "./avatar-source.ts";
export const MESSAGES_KEY = "shell-browser.wechat.messages";
export const messageKey = (theme: { id: string }) =>
  theme.id === "wechat"
    ? MESSAGES_KEY
    : `shell-browser.plugin.${theme.id}.messages`;

export function validateMessages(value: unknown): Message[] {
  if (!Array.isArray(value))
    throw new Error(
      'messages 必须是消息数组，例如 [{"direction":"incoming","text":"你好"}]',
    );
  if (value.length > 1000) throw new Error("最多支持 1000 条消息");
  let previous = Infinity;
  return value.map((entry: unknown, index) => {
    const message = entry as Record<string, unknown>;
    const prefix = `第 ${index + 1} 条消息`;
    if (!message || typeof message !== "object" || Array.isArray(message))
      throw new Error(`${prefix}必须是对象`);
    if (message.direction !== "incoming" && message.direction !== "outgoing")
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
    if (
      message.senderId !== undefined &&
      (typeof message.senderId !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(message.senderId))
    )
      throw new Error(`${prefix}的 senderId 必须是有效用户 id`);
    return {
      direction: message.direction,
      text: message.text,
      minutesAgo,
      ...(typeof message.senderId === "string"
        ? { senderId: message.senderId }
        : {}),
    };
  });
}

export function parseMessages(json: string) {
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("JSON 格式不正确，请检查引号、逗号和括号");
  }
  return validateMessages(value);
}

export function validateContacts(value: unknown): Contact[] {
  if (!Array.isArray(value)) throw new Error("contacts 必须是会话列表数组");
  if (value.length > 200) throw new Error("最多支持 200 个会话");
  const ids = new Set();
  let active = 0;
  const contacts = value.map((entry: unknown, index): Contact => {
    const contact = entry as Record<string, unknown>;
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
    for (const field of ["pinned", "active", "isBot", "isGroup"]) {
      if (contact[field] !== undefined && typeof contact[field] !== "boolean")
        throw new Error(`${prefix}的 ${field} 必须是 true 或 false`);
    }
    if (
      contact.userId !== undefined &&
      (typeof contact.userId !== "string" ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(contact.userId))
    )
      throw new Error(`${prefix}的 userId 不正确`);
    if (contact.active) active += 1;
    const icon = contact.icon;
    let avatar = contact.avatar;
    if (avatar !== undefined) {
      try {
        avatar = parseAvatarSource(avatar).value;
      } catch (error) {
        throw new Error(
          `${prefix}的 ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      }
    }
    if (
      icon !== undefined &&
      (typeof icon !== "string" || !/^[a-z][a-z0-9-]*$/.test(icon))
    )
      throw new Error(`${prefix}的 icon 不正确`);
    const avatarLocale = contact.avatarLocale;
    if (
      avatarLocale !== undefined &&
      !["zh", "en", "ja"].includes(String(avatarLocale))
    )
      throw new Error(`${prefix}的 avatarLocale 必须为 zh、en 或 ja`);
    return {
      id,
      name: contact.name,
      ...(typeof contact.userId === "string" ? { userId: contact.userId } : {}),
      ...(avatarLocale
        ? { avatarLocale: avatarLocale as Contact["avatarLocale"] }
        : {}),
      ...(typeof avatar === "string" && avatar ? { avatar } : {}),
      ...(typeof icon === "string" && icon ? { icon } : {}),
      ...(typeof contact.isBot === "boolean" ? { isBot: contact.isBot } : {}),
      ...(typeof contact.isGroup === "boolean"
        ? { isGroup: contact.isGroup }
        : {}),
      preview: contact.preview ?? "",
      minutesAgo,
      pinned: contact.pinned === true,
      active: contact.active === true,
      ...(contact.messages !== undefined
        ? { messages: validateMessages(contact.messages) }
        : {}),
    };
  });
  if (active > 1) throw new Error("会话列表只能有一个 active 为 true 的会话");
  if (!active && contacts.length)
    (contacts.find((contact) => !contact.pinned) || contacts[0]).active = true;
  return contacts;
}

export function validateUsers(value: unknown, prefix = "users"): ChatUser[] {
  if (!Array.isArray(value)) throw new Error(`${prefix} 必须是用户数组`);
  if (value.length > 1000) throw new Error(`${prefix}最多支持 1000 个用户`);
  const ids = new Set<string>();
  return value.map((entry: unknown, index) => {
    const member = entry as Record<string, unknown>;
    const label = `${prefix}的第 ${index + 1} 个用户`;
    if (!member || typeof member !== "object" || Array.isArray(member))
      throw new Error(`${label}必须是对象`);
    if (
      typeof member.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(member.id) ||
      ids.has(member.id)
    )
      throw new Error(`${label}的 id 不正确或重复`);
    ids.add(member.id);
    if (
      typeof member.name !== "string" ||
      !member.name.trim() ||
      member.name.length > 100
    )
      throw new Error(`${label}的 name 必须是非空名称，最多 100 字`);
    if (
      member.avatarLocale !== undefined &&
      !["zh", "en", "ja"].includes(String(member.avatarLocale))
    )
      throw new Error(`${label}的 avatarLocale 必须为 zh、en 或 ja`);
    let avatar: string | undefined;
    if (member.avatar !== undefined) {
      try {
        avatar = parseAvatarSource(member.avatar).value;
      } catch (error) {
        throw new Error(`${label}的 avatar 不正确`, { cause: error });
      }
    }
    return {
      id: member.id,
      name: member.name,
      ...(avatar ? { avatar } : {}),
      ...(member.avatarLocale
        ? { avatarLocale: member.avatarLocale as ChatUser["avatarLocale"] }
        : {}),
    };
  });
}

export function isGroupSession(session: Partial<Contact>) {
  return session.isGroup === true;
}

export function resolveMessageSender(
  users: ChatUser[],
  session: Partial<Contact>,
  message: Message,
): ChatUser {
  const id =
    message.senderId ||
    (!isGroupSession(session) ? session.userId || session.id : undefined);
  return (
    users.find((user) => user.id === id) || {
      id: id || "unknown",
      name: id || "未知用户",
    }
  );
}

export function sessionViews(conversation: Conversation): Contact[] {
  return conversation.sessions.map((session) => {
    const user = conversation.users.find((user) => user.id === session.userId);
    return user
      ? { ...user, ...session, avatar: session.avatar || user.avatar }
      : session;
  });
}

export function validateConversation(value: unknown): Conversation {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("消息 JSON 必须包含 users 和 sessions");
  const input = value as Record<string, unknown>;
  if ("contacts" in input || "messages" in input)
    throw new Error("消息 JSON 顶层只支持 users 和 sessions");
  const users = validateUsers(input.users);
  const rawSessions = input.sessions;
  if (!Array.isArray(rawSessions))
    throw new Error("sessions 必须是会话列表数组");
  const sessions = validateContacts(
    rawSessions.map((entry: unknown) => {
      if (!entry || typeof entry !== "object") return entry;
      const session = entry as Record<string, unknown>;
      if ("members" in session)
        throw new Error("会话不支持 members，请使用顶层 users");
      const user = users.find((user) => user.id === session.userId);
      if (session.userId !== undefined && !user)
        throw new Error("会话的 userId 未在 users 中声明");
      return { ...session, name: session.name ?? user?.name };
    }),
  );
  for (const session of sessions) {
    session.messages ??= [];
    const latest = session.messages.at(-1);
    if (latest) session.minutesAgo = latest.minutesAgo;
    if (session.userId)
      if (!session.icon || session.icon === "initial") {
        delete session.avatar;
        delete session.avatarLocale;
      }
  }
  return { users, sessions };
}

export function selectConversation(
  conversation: Conversation,
  id: string,
): Conversation {
  const current = validateConversation(conversation);
  if (!current.sessions.some((session) => session.id === id))
    throw new Error("会话不存在");
  return {
    users: current.users,
    sessions: current.sessions.map((session) => ({
      ...session,
      active: session.id === id,
    })),
  };
}

export function activeMessages(conversation: Conversation): Message[] {
  return (
    (
      conversation.sessions.find((session) => session.active) ||
      conversation.sessions[0]
    )?.messages ?? []
  );
}

export function displayMessages(messages: Message[]): Message[] {
  return messages.length
    ? messages
    : [{ direction: "incoming", text: "[不支持的消息]", minutesAgo: 0 }];
}

export function parseConversation(json: string) {
  let value;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("JSON 格式不正确，请检查引号、逗号和括号");
  }
  return validateConversation(value);
}

export function getConversation(
  key = MESSAGES_KEY,
  defaultConversation?: Conversation,
) {
  const saved = configurationStorage.getItem(key);
  if (saved !== null) {
    try {
      return parseConversation(saved);
    } catch {
      /* Use defaults if saved data is malformed. */
    }
  }
  return validateConversation(
    defaultConversation ?? { users: [], sessions: [] },
  );
}

export function saveConversation(value: unknown, key = MESSAGES_KEY) {
  if (value === null) configurationStorage.removeItem(key);
  else
    configurationStorage.setItem(
      key,
      JSON.stringify(validateConversation(value)),
    );
}

export function getMessageDraft(
  key = MESSAGES_KEY,
  defaultConversation?: Conversation,
) {
  const saved = configurationStorage.getItem(`${key}.draft`);
  if (saved !== null) return saved;
  return JSON.stringify(getConversation(key, defaultConversation), null, 2);
}
export function saveMessageDraft(value: string, key = MESSAGES_KEY) {
  configurationStorage.setItem(`${key}.draft`, value);
}
