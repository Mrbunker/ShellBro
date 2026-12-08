import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { formatTimestamp } from "../src/time.ts";
import { loadPreferences, normalizePreferences } from "../src/preferences.ts";

test("today uses the actual local time", () => {
  const now = new Date(2026, 11, 7, 12, 30).getTime();
  assert.equal(
    formatTimestamp(new Date(2026, 11, 7, 9, 5).getTime(), now),
    "09:05",
  );
});

test("a message switches to yesterday when the system crosses midnight", () => {
  const sent = new Date(2026, 11, 6, 23, 58).getTime();
  assert.equal(
    formatTimestamp(sent, new Date(2026, 11, 6, 23, 59).getTime()),
    "23:58",
  );
  assert.equal(
    formatTimestamp(sent, new Date(2026, 11, 7, 0, 2).getTime()),
    "昨天 23:58",
  );
  assert.equal(
    formatTimestamp(sent, new Date(2026, 11, 7, 0, 2).getTime(), true),
    "昨天",
  );
});

test("older messages display weekday or calendar date", () => {
  const now = new Date(2026, 11, 7, 12).getTime();
  assert.equal(
    formatTimestamp(new Date(2026, 11, 5, 10, 30).getTime(), now, true),
    "星期六",
  );
  assert.equal(
    formatTimestamp(new Date(2026, 10, 18, 10, 30).getTime(), now, true),
    "11/18",
  );
  assert.equal(
    formatTimestamp(new Date(2025, 11, 31, 10, 30).getTime(), now),
    "2025/12/31 10:30",
  );
});

test("saved layout values are finite and stay within useful bounds", () => {
  assert.deepEqual(
    normalizePreferences({
      contactsWidth: 10000,
      panelGap: -10,
      messageGap: "invalid",
    }),
    {
      contactsWidth: 420,
      panelGap: 0,
      messageGap: 16,
    },
  );
  assert.deepEqual(normalizePreferences(), {
    contactsWidth: 240,
    panelGap: 0,
    messageGap: 16,
  });
});

test("the previous default layout migrates without replacing a custom sidebar width", () => {
  const previous = globalThis.localStorage;
  try {
    globalThis.localStorage = createStorage({
      getItem: () =>
        JSON.stringify({ contactsWidth: 264, panelGap: 0, messageGap: 18 }),
    });
    assert.deepEqual(loadPreferences(), {
      contactsWidth: 240,
      panelGap: 0,
      messageGap: 16,
    });
    globalThis.localStorage = createStorage({
      getItem: () =>
        JSON.stringify({ contactsWidth: 335, panelGap: 12, messageGap: 24 }),
    });
    assert.deepEqual(loadPreferences(), {
      contactsWidth: 335,
      panelGap: 12,
      messageGap: 24,
    });
  } finally {
    globalThis.localStorage = previous;
  }
});
