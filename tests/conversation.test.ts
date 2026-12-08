import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import data from "../src/plugins/wechat/data.ts";
import {
  getConversation,
  getMessageDraft,
  parseConversation,
  saveConversation,
  MESSAGES_KEY,
  validateConversation,
  selectConversation,
  displayMessages,
  activeMessages,
} from "../src/chat-messages.ts";
import { sortContactsByTime } from "../src/plugins/contact-order.ts";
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

test("legacy conversation formats are rejected and invalid drafts remain untouched", () =>
  withStore((store) => {
    assert.throws(() => validateConversation([]), /users 和 sessions/);
    assert.throws(
      () => validateConversation({ contacts: [], messages: [] }),
      /只支持 users 和 sessions/,
    );
    assert.throws(
      () =>
        validateConversation({
          users: [],
          sessions: [{ name: "群聊", members: [] }],
        }),
      /不支持 members/,
    );
    store.set(`${MESSAGES_KEY}.draft`, "[");
    assert.equal(getMessageDraft(MESSAGES_KEY, data), "[");
  }));

test("contact list and messages save independently and invalid content leaves the saved data intact", () =>
  withStore((store) => {
    const custom = {
      users: [],
      sessions: [
        {
          id: "test",
          name: "随便",
          preview: "别的内容",
          avatar: "su-xiaobo.jpg",
          pinned: true,
          active: true,
          messages: [{ direction: "incoming", text: "啊？" }],
        },
      ],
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
          sessions: [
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
          sessions: [{ name: "A", avatar: "../file" }],
        }),
      /avatar/,
    );
    assert.throws(
      () => parseConversation('{"messages":[]}'),
      /users 和 sessions/,
    );
    assert.deepEqual(getConversation(), saved);
    saveConversation({ users: [], sessions: [] });
    assert.deepEqual(getConversation(), { users: [], sessions: [] });
  }));

test("contacts sort strictly by time while pinned and active state do not affect position", () => {
  const contacts = [
    { id: "pinned-old", pinned: true, minutesAgo: 20 },
    { id: "active-middle", active: true, minutesAgo: 5 },
    { id: "new", minutesAgo: 1 },
    { id: "same-time-first", minutesAgo: 5 },
    { id: "same-time-second", pinned: true, minutesAgo: 5 },
  ];
  const original = [...contacts];
  const sorted = sortContactsByTime(contacts);
  assert.deepEqual(
    sorted.map((item) => item.id),
    [
      "new",
      "active-middle",
      "same-time-first",
      "same-time-second",
      "pinned-old",
    ],
  );
  assert.deepEqual(contacts, original);
});

test("session time follows its latest message while empty sessions retain their own time", () => {
  const conversation = validateConversation({
    users: [],
    sessions: [
      {
        id: "with-messages",
        name: "有消息",
        minutesAgo: 99,
        messages: [
          { direction: "incoming", text: "较早", minutesAgo: 8 },
          { direction: "outgoing", text: "最新", minutesAgo: 3 },
        ],
      },
      {
        id: "empty",
        name: "空会话",
        minutesAgo: 12,
        messages: [],
      },
    ],
  });
  assert.equal(conversation.sessions[0]!.minutesAgo, 3);
  assert.equal(conversation.sessions[1]!.minutesAgo, 12);
});

test("each chat stays with its session through selection and persistence", () =>
  withStore(() => {
    const original = validateConversation({
      users: [],
      sessions: [
        {
          id: "first",
          name: "原会话",
          active: true,
          messages: [
            { direction: "incoming", text: "只属于原会话", minutesAgo: 1 },
          ],
        },
        { id: "second", name: "空会话", pinned: true, messages: [] },
      ],
    });
    const other = selectConversation(original, "second");
    assert.deepEqual(activeMessages(other), []);
    assert.equal(other.sessions[1].active, true);
    assert.equal(other.sessions[0].active, false);
    assert.equal(original.sessions[0].active, true);
    saveConversation(other);
    const restored = selectConversation(getConversation(), "first");
    assert.equal(activeMessages(restored)[0].text, "只属于原会话");
    assert.deepEqual(restored.sessions[1].messages, []);
    assert.throws(() => selectConversation(restored, "missing"), /会话不存在/);
  }));

test("per-session messages validate independently", () => {
  const value = {
    users: [],
    sessions: [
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
        sessions: [
          { name: "错误", messages: [{ direction: "bad", text: "错误" }] },
        ],
      }),
    /direction/,
  );
  assert.throws(
    () =>
      validateConversation({
        ...value,
        sessions: [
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

test("session message updates leave other chats unchanged", () =>
  withStore(() => {
    const original = validateConversation({
      users: [],
      sessions: [
        {
          id: "a",
          name: "A",
          active: true,
          messages: [{ direction: "incoming", text: "A" }],
        },
        {
          id: "b",
          name: "B",
          messages: [{ direction: "incoming", text: "B" }],
        },
      ],
    });
    original.sessions[0].messages = [
      { direction: "incoming", text: "新的 A", minutesAgo: 1 },
    ];
    saveConversation(original);
    const conversation = getConversation();
    assert.equal(activeMessages(conversation)[0].text, "新的 A");
    assert.equal(
      activeMessages(selectConversation(conversation, "b"))[0].text,
      "B",
    );
  }));

test("empty chat displays one incoming fallback without changing the saved array", () => {
  const empty = validateConversation({ users: [], sessions: [] });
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

test("users are shared across sessions and survive selection and serialization", () =>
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
    selected.sessions.find((session) => session.active)!.messages = [
      {
        direction: "incoming",
        senderId: "bob",
        text: "另一个人",
        minutesAgo: 0,
      },
    ];
    saveConversation(selected);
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

test("full default conversation restores every session and user without overriding saved edits", () =>
  withStore(() => {
    const defaults = validateConversation(data);
    const key = "shell-browser.test.defaults";
    const fresh = getConversation(key, defaults);
    assert.deepEqual(fresh, defaults);
    assert.deepEqual(JSON.parse(getMessageDraft(key, defaults)), defaults);
    const group = fresh.sessions.find(
      (session) =>
        session.isGroup &&
        session.messages?.some((message) => message.senderId),
    );
    assert.ok(group);
    assert.ok(
      group.messages!.every(
        (message) =>
          !message.senderId ||
          fresh.users.some((user) => user.id === message.senderId),
      ),
    );
    fresh.users[0].name = "自定义名称";
    saveConversation(fresh, key);
    assert.equal(getConversation(key, defaults).users[0].name, "自定义名称");
    assert.notEqual(defaults.users[0].name, "自定义名称");
    saveConversation(null, key);
    assert.deepEqual(getConversation(key, defaults), defaults);
  }));

test("shared users and sender ids survive saving and switching; legacy members are rejected", () =>
  withStore(() => {
    const value = {
      users: [
        {
          id: "user-1",
          name: "成员",
          avatar: "member.png",
          avatarLocale: "zh" as const,
        },
      ],
      sessions: [
        {
          id: "group",
          name: "群聊",
          isGroup: true,
          active: true,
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
      value.users[0],
    );
    assert.equal(restored.sessions[0].isGroup, true);
    for (const fields of [
      { isGroup: "true" },
      { members: [] },
      {
        messages: [{ direction: "incoming", senderId: "../bad", text: "错误" }],
      },
    ]) {
      assert.throws(() =>
        saveConversation({
          users: [],
          sessions: [{ name: "群聊", ...fields }],
        }),
      );
    }
    assert.deepEqual(getConversation(), validateConversation(value));
  }));
