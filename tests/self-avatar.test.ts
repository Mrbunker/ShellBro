import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  avatarFromFile,
  DEFAULT_SELF_AVATAR,
  getSelfAvatar,
  isAvatarDataUrl,
  saveSelfAvatar,
} from "../src/self-avatar.ts";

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
  globalThis.localStorage = createStorage({
    getItem: (key) => store.get(key) || null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  });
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

test("the shared default is a solid gray avatar without text", () => {
  const svg = decodeURIComponent(DEFAULT_SELF_AVATAR.split(",", 2)[1]!);
  assert.match(svg, /fill="#90a4ae"/);
  assert.doesNotMatch(svg, /<text/);
});

test("unsupported or oversized files fail before decoding", async () => {
  await assert.rejects(
    avatarFromFile(new File(["x"], "test.svg", { type: "image/svg+xml" })),
    /请选择/,
  );
  await assert.rejects(
    avatarFromFile(
      new File([new Uint8Array(11 * 1024 * 1024)], "test.jpg", {
        type: "image/jpeg",
      }),
    ),
    /10MB/,
  );
});
