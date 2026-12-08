import type { PluginManifest } from "../src/types.ts";
import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest, validateTheme } from "../src/plugins/manifest.ts";
import { getMessages, messageKey, saveMessages } from "../src/chat-messages.ts";
import {
  getPluginSettings,
  savePluginSettings,
} from "../src/plugins/settings-store.ts";

const manifest = {
  apiVersion: 1,
  id: "paper",
  name: "Paper",
  version: "1.0.0",
  entry: "theme.mjs",
  settings: [
    { key: "background", label: "Background", type: "text", default: "#fff" },
  ],
} satisfies PluginManifest;
test("plugin API and settings declarations reject unsupported and ambiguous contracts", () => {
  assert.equal(validateManifest(manifest).id, "paper");
  assert.throws(() => validateManifest({ ...manifest, apiVersion: 2 }));
  assert.throws(() =>
    validateManifest({
      ...manifest,
      settings: [...manifest.settings, ...manifest.settings],
    }),
  );
  assert.throws(() =>
    validateManifest({
      ...manifest,
      settings: [{ key: "color", label: "Color", type: "select" }],
    }),
  );
  assert.throws(() => validateTheme({ renderShell() {} }));
  assert.throws(() =>
    validateTheme({ renderShell() {}, renderStart() {}, mountShell: true }),
  );
});
test("plugin preferences and messages remain independent across installed themes", () => {
  const previous = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  });
  try {
    const other = { ...manifest, id: "other" };
    savePluginSettings(manifest, { background: "#faf7f2" });
    assert.equal(getPluginSettings(other).background, "#fff");
    assert.equal(getPluginSettings(manifest).background, "#faf7f2");
    saveMessages(
      [{ direction: "incoming", text: "啊", minutesAgo: 1 }],
      messageKey(manifest),
    );
    assert.equal(getMessages([], messageKey(manifest)).length, 1);
    assert.deepEqual(getMessages([], messageKey(other)), []);
  } finally {
    globalThis.localStorage = previous;
  }
});

test("legacy plugin URL settings are replaced by the host's general setting", () => {
  assert.deepEqual(
    validateManifest({
      ...manifest,
      settings: [
        {
          key: "hideCurrentUrl",
          type: "switch",
          label: "输入框不展示当前 URL",
          default: true,
        },
      ],
    }).settings,
    [],
  );
  assert.throws(() =>
    validateManifest({
      ...manifest,
      settings: [
        { key: "enabled", type: "switch", label: "启用", default: "true" },
      ],
    }),
  );
});
