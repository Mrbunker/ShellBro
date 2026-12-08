import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  savePreviewBookmark,
  readBookmarks,
  validateBookmark,
} from "../src/bookmarks.ts";
test("preview bookmarks normalize URLs, deduplicate and retain IDs when edited", () => {
  const stored = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  });
  const first = savePreviewBookmark({
    url: "https://example.com",
    title: "Example",
  });
  const duplicate = savePreviewBookmark({
    url: "https://example.com/",
    title: "Again",
  });
  assert.equal(first.id, duplicate.id);
  assert.equal(readBookmarks().length, 1);
  const edited = savePreviewBookmark({
    ...duplicate,
    url: "https://example.com/page",
    title: "Edited",
  });
  assert.equal(edited.id, first.id);
  assert.equal(readBookmarks()[0].title, "Edited");
  assert.throws(() =>
    savePreviewBookmark({ url: "file:///tmp/file", title: "" }),
  );
  assert.equal(readBookmarks().length, 1);
  assert.equal(
    validateBookmark({ url: "https://example.com", title: "" }).title,
    "example.com",
  );
  Reflect.deleteProperty(globalThis, "localStorage");
});
