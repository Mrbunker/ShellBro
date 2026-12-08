import { generatedAvatar } from "../src/generated-avatar.ts";
import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseAvatarSource,
  resolveAvatarSource,
  localAvatarPaths,
} from "../src/avatar-source.ts";
import {
  validateConversation,
  saveConversation,
  getConversation,
} from "../src/chat-messages.ts";

test("avatars accept user files, network URLs and platform absolute paths", () => {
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

test("relative resources stay inside the avatar directory and unsupported schemes are rejected", () => {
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

test("rendering loads relative avatars from user configuration and delegates absolute paths to Tauri", () => {
  const asset = (value: string) => `theme://localhost/test/revision/${value}`;
  const options = {
    native: true,
    directory: "/Users/person/Library/Application Support/ShellBro",
    convert: (value: string) => `asset:${encodeURIComponent(value)}`,
  };
  assert.equal(
    resolveAvatarSource("photo.png", asset, options),
    `asset:${encodeURIComponent(options.directory + "/avatars/photo.png")}`,
  );
  assert.equal(
    resolveAvatarSource("avatars/photo.png", asset, options),
    `asset:${encodeURIComponent(options.directory + "/avatars/photo.png")}`,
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
    generatedAvatar(),
  );
});

test("local file grants include user-relative images and icon files without unused image paths", () => {
  assert.deepEqual(
    localAvatarPaths(
      [
        { avatar: "/tmp/a.png" },
        { avatar: "/tmp/a.png" },
        { avatar: "https://example.com/a.png" },
        { avatar: "photo.png" },
        { avatar: "/tmp/unused.png", icon: "service" },
      ],
      "/config",
    ),
    ["/tmp/a.png", "/config/avatars/photo.png", "/config/avatars/service.svg"],
  );
});

test("conversation storage retains each avatar source without losing messages", () => {
  const previous = globalThis.localStorage;
  const stored = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  });
  try {
    const value = {
      users: [],
      sessions: [
        { name: "A", avatar: "photo.png", messages: [] },
        {
          name: "B",
          avatar: "https://example.com/photo.png",
          messages: [],
        },
        { name: "C", avatar: "/Users/person/头像.png", messages: [] },
      ],
    };
    const normalized = validateConversation(value);
    saveConversation(value);
    assert.deepEqual(getConversation(), normalized);
    assert.throws(() =>
      saveConversation({
        ...value,
        sessions: [{ name: "D", avatar: "../outside.png", messages: [] }],
      }),
    );
    assert.deepEqual(getConversation(), normalized);
  } finally {
    globalThis.localStorage = previous;
  }
});

test("user images are authorized alongside conversation avatars", () => {
  assert.deepEqual(
    localAvatarPaths(
      [
        {
          icon: "group-avatar",
        },
        { avatar: "member.png" },
        { avatar: "/tmp/member.jpg" },
        { avatar: "https://example.com/member.png" },
      ],
      "/config",
    ),
    ["/config/avatars/member.png", "/tmp/member.jpg"],
  );
});

test("browser preview preserves each user's fallback for inaccessible local avatars", () => {
  const fallback = generatedAvatar("小波");
  for (const source of ["person.png", "/tmp/person.png"])
    assert.equal(
      resolveAvatarSource(source, (path) => path, { native: false, fallback }),
      fallback,
    );
});

test("bundled avatars resolve through the selected plugin while user files remain local", () => {
  assert.deepEqual(parseAvatarSource("plugin:avatars/user.png"), {
    kind: "plugin",
    value: "plugin:avatars/user.png",
  });
  for (const native of [true, false]) {
    assert.equal(
      resolveAvatarSource(
        "plugin:avatars/user.png",
        (file) => `theme://localhost/demo/revision/${file}`,
        { native },
      ),
      "theme://localhost/demo/revision/avatars/user.png",
    );
  }
  assert.deepEqual(
    localAvatarPaths(
      [{ avatar: "plugin:avatars/user.png" }, { avatar: "user.png" }],
      "/config",
    ),
    ["/config/avatars/user.png"],
  );
  for (const source of [
    "plugin:avatars/../private.png",
    "plugin:avatars/%2e%2e/private.png",
    "plugin:/tmp/private.png",
    "plugin:https://example.com/image.png",
    "plugin:other/image.png",
    "plugin:avatars\\image.png",
  ])
    assert.throws(() => parseAvatarSource(source));
});
