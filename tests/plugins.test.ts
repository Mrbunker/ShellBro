import type { PluginManifest } from "../src/types.ts";
import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest, validateTheme } from "../src/plugins/manifest.ts";
import {
  getConversation,
  messageKey,
  saveConversation,
} from "../src/chat-messages.ts";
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

test("styleTheme select options retain manifest labels and opt into swatches explicitly", () => {
  const field = {
    key: "styleTheme",
    type: "select",
    label: "Paper style",
    options: [{ value: "paper", label: "Paper" }],
  } satisfies NonNullable<PluginManifest["settings"]>[number];
  assert.deepEqual(
    validateManifest({ ...manifest, settings: [field] }).settings,
    [field],
  );
  const withSwatch = {
    ...field,
    options: [{ ...field.options[0], swatch: { light: "#fff", dark: "#111" } }],
  };
  assert.deepEqual(
    validateManifest({ ...manifest, settings: [withSwatch] }).settings,
    [withSwatch],
  );
  assert.throws(() =>
    validateManifest({
      ...manifest,
      settings: [
        {
          ...field,
          options: [{ ...field.options[0], swatch: { light: "#fff" } }],
        },
      ],
    }),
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
    saveConversation(
      {
        users: [],
        sessions: [
          {
            name: "会话",
            messages: [{ direction: "incoming", text: "啊", minutesAgo: 1 }],
          },
        ],
      },
      messageKey(manifest),
    );
    assert.equal(getConversation(messageKey(manifest)).sessions.length, 1);
    assert.deepEqual(getConversation(messageKey(other)), {
      users: [],
      sessions: [],
    });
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
