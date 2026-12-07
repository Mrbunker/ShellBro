import test from "node:test";
import assert from "node:assert/strict";
import {
  avatarFromFile,
  DEFAULT_SELF_AVATAR,
  getSelfAvatar,
  isAvatarDataUrl,
  saveSelfAvatar,
} from "../src/self-avatar.js";

test("saved avatars accept raster data URLs and reject unrelated URLs", () => {
  assert.equal(isAvatarDataUrl("data:image/jpeg;base64,aGVsbG8="), true);
  assert.equal(isAvatarDataUrl("data:image/png;base64,aGVsbG8="), true);
  assert.equal(isAvatarDataUrl("https://example.com/avatar.jpg"), false);
  assert.equal(isAvatarDataUrl("data:image/svg+xml;base64,aGVsbG8="), false);
  assert.equal(isAvatarDataUrl("data:text/html;base64,aGVsbG8="), false);
});

test("a custom avatar persists and resetting it returns to the default", () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) || null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
  try {
    assert.equal(getSelfAvatar(), DEFAULT_SELF_AVATAR);
    const custom = "data:image/jpeg;base64,aGVsbG8=";
    saveSelfAvatar(custom);
    assert.equal(getSelfAvatar(), custom);
    saveSelfAvatar(null);
    assert.equal(getSelfAvatar(), DEFAULT_SELF_AVATAR);
  } finally {
    globalThis.localStorage = previous;
  }
});

test("unsupported or oversized files fail before decoding", async () => {
  await assert.rejects(
    avatarFromFile({ type: "image/svg+xml", size: 1 }),
    /请选择/,
  );
  await assert.rejects(
    avatarFromFile({ type: "image/jpeg", size: 11 * 1024 * 1024 }),
    /10MB/,
  );
});
