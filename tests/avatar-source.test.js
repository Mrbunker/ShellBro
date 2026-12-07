import test from "node:test";
import assert from "node:assert/strict";
import {
  parseAvatarSource,
  resolveAvatarSource,
  localAvatarPaths,
} from "../src/avatar-source.js";
import {
  validateConversation,
  saveConversation,
  getConversation,
} from "../src/chat-messages.js";

test("avatars accept plugin files, network URLs and platform absolute paths", () => {
  assert.deepEqual(parseAvatarSource("su-xiaobo.jpg"), {
    kind: "relative",
    value: "su-xiaobo.jpg",
  });
  assert.equal(parseAvatarSource("avatars/我的头像.png").kind, "relative");
  assert.deepEqual(parseAvatarSource(" https://example.com/my avatar.png "), {
    kind: "remote",
    value: "https://example.com/my%20avatar.png",
  });
  for (const value of [
    "/Users/person/Pictures/my avatar.png",
    "C:\\Users\\person\\Pictures\\头像.jpg",
    "\\\\server\\share\\photo.png",
  ]) {
    assert.deepEqual(parseAvatarSource(value), { kind: "local", value });
  }
});

test("relative resources stay inside the plugin and unsupported schemes are rejected", () => {
  for (const value of [
    "",
    "../outside.png",
    "nested/../outside.png",
    "%2e%2e/outside.png",
    "nested/%2foutside.png",
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///tmp/image.png",
    "https://[bad",
    "/tmp/a\0.png",
  ]) {
    assert.throws(() => parseAvatarSource(value));
  }
});

test("rendering prefixes only relative avatars and delegates local paths to Tauri", () => {
  const asset = (value) => `theme://localhost/test/revision/${value}`;
  const options = {
    native: true,
    convert: (value) => `asset:${encodeURIComponent(value)}`,
  };
  assert.equal(
    resolveAvatarSource("photo.png", asset, options),
    "theme://localhost/test/revision/avatars/photo.png",
  );
  assert.equal(
    resolveAvatarSource("avatars/photo.png", asset, options),
    "theme://localhost/test/revision/avatars/photo.png",
  );
  assert.equal(
    resolveAvatarSource("https://example.com/photo.png", asset, options),
    "https://example.com/photo.png",
  );
  assert.equal(
    resolveAvatarSource("/Users/person/my photo.png", asset, options),
    "asset:%2FUsers%2Fperson%2Fmy%20photo.png",
  );
  assert.equal(
    resolveAvatarSource("/tmp/photo.png", asset, { native: false }),
    asset("avatars/self.jpg"),
  );
});

test("local file grants exclude unused icons and remote files and deduplicate paths", () => {
  assert.deepEqual(
    localAvatarPaths([
      { avatar: "/tmp/a.png" },
      { avatar: "/tmp/a.png" },
      { avatar: "https://example.com/a.png" },
      { avatar: "photo.png" },
      { avatar: "/tmp/unused.png", icon: "service" },
    ]),
    ["/tmp/a.png"],
  );
});

test("conversation storage retains each avatar source without losing messages", () => {
  const previous = globalThis.localStorage;
  const stored = new Map();
  globalThis.localStorage = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  };
  try {
    const value = {
      contacts: [
        { name: "A", avatar: "photo.png" },
        { name: "B", avatar: "https://example.com/photo.png" },
        { name: "C", avatar: "/Users/person/头像.png" },
      ],
      messages: [{ direction: "incoming", text: "啊？", minutesAgo: 1 }],
    };
    const normalized = validateConversation(value);
    saveConversation(value);
    assert.deepEqual(getConversation(), normalized);
    assert.throws(() =>
      saveConversation({
        ...value,
        contacts: [{ name: "D", avatar: "../outside.png" }],
      }),
    );
    assert.deepEqual(getConversation(), normalized);
  } finally {
    globalThis.localStorage = previous;
  }
});
