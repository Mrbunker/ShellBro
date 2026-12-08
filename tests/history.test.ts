import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "./storage.ts";
import {
  readPreviewHistory,
  recordPreviewVisit,
  filterHistory,
} from "../src/history.ts";

test("preview history persists, deduplicates reloads and caps storage", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = createStorage();
  try {
    recordPreviewVisit("https://example.com", "Example");
    recordPreviewVisit("https://example.com/", "Updated");
    assert.equal(readPreviewHistory().length, 1);
    assert.equal(readPreviewHistory()[0].title, "Updated");
    for (let i = 0; i < 505; i++)
      recordPreviewVisit(`https://example.com/${i}`, `Page ${i}`);
    assert.equal(readPreviewHistory().length, 500);
    assert.equal(readPreviewHistory()[0].title, "Page 504");
    assert.equal(filterHistory(readPreviewHistory(), " PAGE 504 ").length, 1);
    assert.equal(
      filterHistory(readPreviewHistory(), "example.com").length,
      500,
    );
  } finally {
    globalThis.localStorage = original;
  }
});

test("history ignores malformed records and non-web links", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = createStorage();
  try {
    localStorage.setItem("shell-browser.history", "broken");
    assert.deepEqual(readPreviewHistory(), []);
    localStorage.setItem(
      "shell-browser.history",
      JSON.stringify([
        { url: "javascript:alert(1)", title: "Bad", visitedAt: 1 },
        { url: "https://example.com", title: "Bad date", visitedAt: 1e20 },
        { url: "https://example.com", title: "Valid", visitedAt: 1 },
        null,
      ]),
    );
    assert.deepEqual(readPreviewHistory(), [
      { url: "https://example.com", title: "Valid", visitedAt: 1 },
    ]);
  } finally {
    globalThis.localStorage = original;
  }
});
