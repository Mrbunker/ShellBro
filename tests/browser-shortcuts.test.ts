import test from "node:test";
import assert from "node:assert/strict";
import { browserShortcut } from "../src/shortcuts.ts";
const key = (value: string, modifiers: Partial<KeyboardEvent> = {}) => ({
  key: value,
  code: "",
  metaKey: true,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...modifiers,
});
test("bookmark shortcuts respect platform modifiers and reserve plain typing", () => {
  assert.equal(browserShortcut(key("d")), "bookmark-add");
  assert.equal(browserShortcut(key("b", { shiftKey: true })), "bookmarks");
  assert.equal(browserShortcut(key("b", { altKey: true })), "bookmarks-manage");
  assert.equal(browserShortcut(key("b")), null);
  assert.equal(browserShortcut(key("d", { metaKey: false })), null);
  assert.equal(
    browserShortcut(key("d", { metaKey: false, ctrlKey: true }), false),
    "bookmark-add",
  );
  assert.equal(
    browserShortcut(key("b", { altKey: true, shiftKey: true })),
    null,
  );
});
test("browser keys support physical brackets and plus; selected text search stays removed", () => {
  assert.equal(browserShortcut(key("【", { code: "BracketLeft" })), "back");
  assert.equal(browserShortcut(key("+", { shiftKey: true })), "zoom-in");
  assert.equal(browserShortcut(key("R", { shiftKey: true })), "force-reload");
  assert.equal(browserShortcut(key("G", { shiftKey: true })), "find-previous");
  assert.equal(browserShortcut(key("e", { shiftKey: true })), null);
});
