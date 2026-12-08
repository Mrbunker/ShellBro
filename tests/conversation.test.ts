import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import data from "../src/plugins/wechat/data.ts";
import {
  getConversation,
  getMessageDraft,
  parseConversation,
  saveConversation,
  saveMessages,
  MESSAGES_KEY,
  validateConversation,
  selectConversation,
  displayMessages,
  activeMessages,
} from "../src/chat-messages.ts";
import {
  shuffleContacts,
  retainContactOrder,
} from "../src/plugins/wechat/contact-order.ts";
import { mobileUserAgent } from "../src/user-agent.ts";

const withStore = (run: (store: Map<string, string>) => void) => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  });
  try {
    run(store);
  } finally {
    globalThis.localStorage = previous;
  }
};

test("legacy messages and drafts migrate without losing defaults or invalid drafts", () =>
  withStore((store) => {
    saveMessages([{ direction: "incoming", text: "嗯", minutesAgo: 1 }]);
    store.set(
      `${MESSAGES_KEY}.draft`,
      '[{"direction":"incoming","text":"嗯","minutesAgo":1}]',
    );
    const migrated = getConversation(data.messages, data.contacts);
    assert.equal(migrated.sessions.length, data.contacts.length);
    assert.equal(
      migrated.sessions.find((contact) => contact.active)!.preview,
      "嗯",
    );
    assert.equal(
      JSON.parse(
        getMessageDraft(data.messages, MESSAGES_KEY, data.contacts),
      ).sessions.find((contact: { active: boolean }) => contact.active)
        .messages[0].text,
      "嗯",
    );
    store.set(`${MESSAGES_KEY}.draft`, "[");
    assert.equal(
      getMessageDraft(data.messages, MESSAGES_KEY, data.contacts),
      "[",
    );
  }));

test("contact list and messages save independently and invalid content leaves the saved data intact", () =>
  withStore((store) => {
    const custom = {
      contacts: [
        {
          id: "test",
          name: "随便",
          preview: "别的内容",
          avatar: "su-xiaobo.jpg",
          pinned: true,
          active: true,
        },
      ],
      messages: [{ direction: "incoming", text: "啊？" }],
    };
    saveConversation(custom);
    const saved = getConversation();
    assert.deepEqual(Object.keys(JSON.parse(store.get(MESSAGES_KEY)!)), [
      "users",
      "sessions",
    ]);
    assert.equal(saved.sessions[0].preview, "别的内容");
    assert.equal(activeMessages(saved)[0].text, "啊？");
    assert.throws(
      () =>
        saveConversation({
          ...custom,
          contacts: [
            { name: "A", active: true },
            { name: "B", active: true },
          ],
        }),
      /只能有一个/,
    );
    assert.throws(
      () =>
        saveConversation({
          ...custom,
          contacts: [{ name: "A", avatar: "../file" }],
        }),
      /avatar/,
    );
    assert.throws(() => parseConversation('{"messages":[]}'), /contacts/);
    assert.deepEqual(getConversation(), saved);
    saveConversation({ contacts: [], messages: [] });
    assert.deepEqual(getConversation(), { users: [], sessions: [] });
  }));

test("shuffling keeps pinned contacts in place and changes all other contacts without dropping selection", () => {
  const contacts = [
    { id: "pin1", pinned: true },
    { id: "active", active: true },
    { id: "pin2", pinned: true },
    { id: "other1" },
    { id: "other2" },
  ];
  const original = [...contacts];
  const shuffled = shuffleContacts(contacts, () => 0.999);
  assert.deepEqual(
    shuffled.slice(0, 2).map((item) => item.id),
    ["pin1", "pin2"],
  );
  assert.notDeepEqual(
    shuffled.slice(2).map((item) => item.id),
    ["active", "other1", "other2"],
  );
  assert.equal(shuffled.find((item) => item.active)!.id, "active");
  assert.deepEqual(
    new Set(shuffled.map((item) => item.id)),
    new Set(contacts.map((item) => item.id)),
  );
  assert.deepEqual(contacts, original);
});

test("selection retains the displayed order after shuffling and appends new contacts", () => {
  const contacts = [{ id: "a", active: true }, { id: "b" }, { id: "c" }];
  const switched = contacts.map((contact) => ({
    ...contact,
    active: contact.id === "b",
  }));
  const ordered = retainContactOrder(
    [...switched, { id: "new", active: false }],
    ["c", "a", "removed", "b"],
  );
  assert.deepEqual(
    ordered.map((contact) => contact.id),
    ["c", "a", "b", "new"],
  );
  assert.equal(ordered.find((contact) => contact.active)!.id, "b");
  assert.deepEqual(
    contacts.map((contact) => contact.id),
    ["a", "b", "c"],
  );
});

test("legacy chat stays with its original contact through selection and persistence", () =>
  withStore(() => {
    const legacy = validateConversation({
      contacts: [
        { id: "first", name: "原会话", active: true },
        { id: "second", name: "空会话", pinned: true },
      ],
      messages: [
        { direction: "incoming", text: "只属于原会话", minutesAgo: 1 },
      ],
    });
    const other = selectConversation(legacy, "second");
    assert.deepEqual(activeMessages(other), []);
    assert.equal(other.sessions[1].active, true);
    assert.equal(other.sessions[0].active, false);
    assert.equal(legacy.sessions[0].active, true);
    saveConversation(other);
    const restored = selectConversation(getConversation(), "first");
    assert.equal(activeMessages(restored)[0].text, "只属于原会话");
    assert.deepEqual(restored.sessions[1].messages, []);
    assert.throws(() => selectConversation(restored, "missing"), /会话不存在/);
  }));

test("per-contact messages take priority and validate independently", () => {
  const value = {
    contacts: [
      {
        id: "a",
        name: "A",
        active: true,
        messages: [{ direction: "incoming", text: "A 的消息", minutesAgo: 3 }],
      },
      {
        id: "b",
        name: "B",
        messages: [{ direction: "outgoing", text: "B 的消息", minutesAgo: 2 }],
      },
    ],
    messages: [{ direction: "incoming", text: "旧镜像", minutesAgo: 1 }],
  };
  const conversation = validateConversation(value);
  assert.equal(activeMessages(conversation)[0].text, "A 的消息");
  assert.equal(
    activeMessages(selectConversation(conversation, "b"))[0].text,
    "B 的消息",
  );
  assert.throws(
    () =>
      validateConversation({
        ...value,
        contacts: [
          { name: "错误", messages: [{ direction: "bad", text: "错误" }] },
        ],
      }),
    /direction/,
  );
  assert.throws(
    () =>
      validateConversation({
        ...value,
        contacts: [
          {
            name: "错误",
            messages: [
              { direction: "incoming", text: "较新", minutesAgo: 1 },
              { direction: "incoming", text: "较旧", minutesAgo: 2 },
            ],
          },
        ],
      }),
    /时间早于/,
  );
});

test("array-only message updates replace the active chat without changing other chats", () =>
  withStore(() => {
    saveConversation({
      contacts: [
        { id: "a", name: "A", active: true },
        {
          id: "b",
          name: "B",
          messages: [{ direction: "incoming", text: "B" }],
        },
      ],
      messages: [{ direction: "incoming", text: "A" }],
    });
    saveMessages([{ direction: "incoming", text: "新的 A" }]);
    const conversation = getConversation();
    assert.equal(activeMessages(conversation)[0].text, "新的 A");
    assert.equal(
      activeMessages(selectConversation(conversation, "b"))[0].text,
      "B",
    );
  }));

test("empty chat displays one incoming fallback without changing the saved array", () => {
  const empty = validateConversation({ contacts: [], messages: [] });
  assert.deepEqual(displayMessages(activeMessages(empty)), [
    { direction: "incoming", text: "[不支持的消息]", minutesAgo: 0 },
  ]);
  assert.deepEqual(activeMessages(empty), []);
  const messages = [
    { direction: "outgoing" as const, text: "有消息", minutesAgo: 1 },
  ];
  assert.equal(displayMessages(messages), messages);
});

test("mobile Chrome keeps the running engine version; WebKit uses an iPhone Safari identity", () => {
  assert.match(
    mobileUserAgent("Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36"),
    /Chrome\/158\.0\.0\.0 Mobile/,
  );
  assert.match(mobileUserAgent("AppleWebKit/605.1.15"), /iPhone.*Mobile\//);
});

test("users are shared across sessions and survive selection, array updates and serialization", () =>
  withStore(() => {
    const value = {
      users: [
        { id: "alice", name: "Alice", avatar: "alice.png" },
        { id: "bob", name: "Bob" },
      ],
      sessions: [
        {
          id: "dm",
          userId: "alice",
          active: true,
          messages: [{ direction: "incoming", text: "私聊", minutesAgo: 2 }],
        },
        {
          id: "group",
          name: "群聊",
          isGroup: true,
          messages: [
            {
              direction: "incoming",
              senderId: "alice",
              text: "群聊",
              minutesAgo: 1,
            },
          ],
        },
      ],
    };
    saveConversation(value);
    const saved = getConversation();
    assert.deepEqual(Object.keys(saved), ["users", "sessions"]);
    assert.equal(saved.sessions[0].name, "Alice");
    assert.equal(saved.sessions[0].avatar, undefined);
    assert.deepEqual(saved.users, value.users);
    const selected = selectConversation(saved, "group");
    saveConversation(selected);
    saveMessages([
      {
        direction: "incoming",
        senderId: "bob",
        text: "另一个人",
        minutesAgo: 0,
      },
    ]);
    const restored = getConversation();
    assert.deepEqual(restored.users, value.users);
    assert.equal(restored.sessions[0].messages![0].text, "私聊");
    assert.equal(activeMessages(restored)[0].senderId, "bob");
    assert.throws(
      () =>
        validateConversation({
          ...value,
          users: [
            { id: "alice", name: "A" },
            { id: "alice", name: "B" },
          ],
        }),
      /重复/,
    );
    assert.throws(
      () => validateConversation({ ...value, users: [] }),
      /userId/,
    );
    assert.throws(
      () =>
        validateConversation({
          ...value,
          users: [{ id: "alice", name: "A", avatar: "../bad.png" }],
        }),
      /avatar/,
    );
  }));

test("legacy group member conflicts keep each sender's identity during migration", () => {
  const result = validateConversation({
    contacts: [
      {
        id: "g1",
        name: "群一",
        isGroup: true,
        members: [{ id: "u", name: "Alice", avatar: "a.png" }],
        messages: [{ direction: "incoming", senderId: "u", text: "A" }],
      },
      {
        id: "g2",
        name: "群二",
        isGroup: true,
        members: [{ id: "u", name: "Bob", avatar: "b.png" }],
        messages: [{ direction: "incoming", senderId: "u", text: "B" }],
      },
    ],
  });
  assert.equal(result.users.length, 2);
  for (const session of result.sessions) {
    assert.equal(session.members, undefined);
    const user = result.users.find(
      (user) => user.id === session.messages![0].senderId,
    )!;
    assert.equal(user.name, session.id === "g1" ? "Alice" : "Bob");
  }
  assert.deepEqual(validateConversation(result), result);
});

test("group members and sender ids survive saving and switching; invalid metadata is rejected", () =>
  withStore(() => {
    const value = {
      contacts: [
        {
          id: "group",
          name: "群聊",
          isGroup: true,
          active: true,
          members: [
            {
              id: "user-1",
              name: "成员",
              avatar: "member.png",
              avatarLocale: "zh",
            },
          ],
          messages: [
            { direction: "incoming", senderId: "user-1", text: "群消息" },
          ],
        },
        { id: "person", name: "私聊" },
      ],
    };
    saveConversation(value);
    const restored = selectConversation(
      selectConversation(getConversation(), "person"),
      "group",
    );
    assert.equal(activeMessages(restored)[0].senderId, "user-1");
    assert.deepEqual(
      restored.users.find((user) => user.id === "user-1"),
      value.contacts[0].members![0],
    );
    assert.equal(restored.sessions[0].members, undefined);
    assert.equal(restored.sessions[0].isGroup, true);
    for (const fields of [
      { isGroup: "true" },
      { members: {} },
      {
        members: [
          { id: "u", name: "A" },
          { id: "u", name: "B" },
        ],
      },
      { members: [{ id: "u", name: "" }] },
      { members: [{ id: "u", name: "A", avatar: "../outside.png" }] },
      { members: [{ id: "u", name: "A", avatarLocale: "xx" }] },
      {
        messages: [{ direction: "incoming", senderId: "../bad", text: "错误" }],
      },
    ]) {
      assert.throws(() =>
        saveConversation({ contacts: [{ name: "群聊", ...fields }] }),
      );
    }
    assert.deepEqual(getConversation(), validateConversation(value));
  }));
