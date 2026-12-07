import test from "node:test";
import assert from "node:assert/strict";
import data from "../src/plugins/wechat/data.js";
import {
  getConversation,
  getMessageDraft,
  parseConversation,
  saveConversation,
  saveMessages,
  MESSAGES_KEY,
} from "../src/chat-messages.js";
import { shuffleContacts } from "../src/plugins/wechat/contact-order.js";
import { mobileUserAgent } from "../src/user-agent.js";

const withStore = (run) => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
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
    assert.equal(migrated.contacts.length, data.contacts.length);
    assert.equal(
      migrated.contacts.find((contact) => contact.active).preview,
      "嗯",
    );
    assert.equal(
      JSON.parse(getMessageDraft(data.messages, MESSAGES_KEY, data.contacts))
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
  withStore(() => {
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
    assert.equal(saved.contacts[0].preview, "别的内容");
    assert.equal(saved.messages[0].text, "啊？");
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
    assert.deepEqual(getConversation(), { contacts: [], messages: [] });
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
  assert.equal(shuffled.find((item) => item.active).id, "active");
  assert.deepEqual(
    new Set(shuffled.map((item) => item.id)),
    new Set(contacts.map((item) => item.id)),
  );
  assert.deepEqual(contacts, original);
});

test("mobile Chrome keeps the running engine version; WebKit uses an iPhone Safari identity", () => {
  assert.match(
    mobileUserAgent("Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36"),
    /Chrome\/158\.0\.0\.0 Mobile/,
  );
  assert.match(mobileUserAgent("AppleWebKit/605.1.15"), /iPhone.*Mobile\//);
});
