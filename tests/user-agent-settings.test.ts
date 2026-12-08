import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  loadUserAgent,
  saveUserAgent,
  loadCustomUserAgent,
  saveCustomUserAgent,
  validateCustomUserAgent,
} from "../src/user-agent.ts";

test("global custom UA survives mode changes and rejects invalid input", () => {
  const previous = globalThis.localStorage,
    values = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  try {
    assert.equal(loadUserAgent(), "desktop");
    saveCustomUserAgent(" GlobalBrowser/1.0 ");
    saveUserAgent("custom");
    assert.equal(loadUserAgent(), "custom");
    assert.equal(loadCustomUserAgent(), "GlobalBrowser/1.0");
    saveUserAgent("mobile");
    saveUserAgent("desktop");
    assert.equal(loadCustomUserAgent(), "GlobalBrowser/1.0");
    assert.throws(() => validateCustomUserAgent(""));
    assert.throws(() => saveCustomUserAgent("bad\r\nHeader: 1"));
    assert.equal(loadCustomUserAgent(), "GlobalBrowser/1.0");
  } finally {
    globalThis.localStorage = previous;
  }
});
