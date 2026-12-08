import { createStorage } from "./storage.ts";
import data from "../src/plugins/wechat/data.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  getMessageDraft,
  getMessages,
  parseMessages,
  saveMessageDraft,
  saveMessages,
} from "../src/chat-messages.ts";

test("custom messages validate JSON, sender, text and chronological timestamps", () => {
  assert.deepEqual(
    parseMessages(
      '[{"direction":"incoming","text":"啊"},{"direction":"outgoing","text":"嗯"}]',
    ),
    [
      { direction: "incoming", text: "啊", minutesAgo: 3 },
      { direction: "outgoing", text: "嗯", minutesAgo: 2 },
    ],
  );
  assert.throws(() => parseMessages("["), /JSON 格式/);
  assert.throws(() => parseMessages("{}"), /数组/);
  assert.throws(
    () => parseMessages('[{"direction":"system","text":"啊"}]'),
    /direction/,
  );
  assert.throws(
    () => parseMessages('[{"direction":"incoming","text":" "}]'),
    /text/,
  );
  assert.throws(
    () =>
      parseMessages('[{"direction":"incoming","text":"啊","minutesAgo":-1}]'),
    /minutesAgo/,
  );
  assert.throws(
    () =>
      parseMessages(
        '[{"direction":"incoming","text":"啊","minutesAgo":2},{"direction":"outgoing","text":"嗯","minutesAgo":3}]',
      ),
    /时间早于/,
  );
});

test("invalid drafts keep saved messages; empty conversations persist and reset restores defaults", () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  });
  try {
    const defaults = getMessages(data.messages);
    const custom = parseMessages(
      '[{"direction":"incoming","text":"<img src=x onerror=alert(1)>"}]',
    );
    saveMessages(custom);
    saveMessageDraft("[");
    assert.deepEqual(getMessages(), custom);
    assert.equal(getMessageDraft(), "[");
    assert.throws(() => saveMessages([{ direction: "invalid", text: "bad" }]));
    assert.deepEqual(getMessages(), custom);
    saveMessages([]);
    assert.deepEqual(getMessages(), []);
    saveMessages(null);
    assert.deepEqual(getMessages(data.messages), defaults);
  } finally {
    globalThis.localStorage = previous;
  }
});
