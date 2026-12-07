import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest, validateTheme } from "../src/plugins/manifest.js";
import { getMessages, messageKey, saveMessages } from "../src/chat-messages.js";
import {
  getPluginSettings,
  savePluginSettings,
} from "../src/plugins/settings-store.js";

const manifest = {
  apiVersion: 1,
  id: "paper",
  name: "Paper",
  version: "1.0.0",
  entry: "theme.mjs",
  settings: [
    { key: "background", label: "Background", type: "text", default: "#fff" },
  ],
};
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
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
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

test("URL visibility migrates once per theme and stays independent", async () => {
  const { addressSettings } =
    await import("../src/plugins/address-settings.js");
  const { loadHideCurrentUrl, migrateLegacyAddressDisplay, displayAddress } =
    await import("../src/address-display.js");
  const previous = globalThis.localStorage;
  const store = new Map([["shell-browser.hide-current-url", "true"]]);
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  try {
    const minimal = { ...manifest, id: "minimal", settings: addressSettings };
    const wechat = { ...manifest, id: "wechat", settings: addressSettings };
    migrateLegacyAddressDisplay([minimal, wechat]);
    assert.equal(loadHideCurrentUrl(minimal), true);
    assert.equal(loadHideCurrentUrl(wechat), true);
    savePluginSettings(minimal, { hideCurrentUrl: false });
    migrateLegacyAddressDisplay([minimal, wechat]);
    assert.equal(loadHideCurrentUrl(minimal), false);
    assert.equal(loadHideCurrentUrl(wechat), true);
    assert.equal(
      displayAddress("https://example.com/", loadHideCurrentUrl(minimal)),
      "https://example.com/",
    );
    assert.equal(
      displayAddress("https://example.com/", loadHideCurrentUrl(wechat)),
      "",
    );
    const exported = { ...minimal, id: "theme-minimal" };
    assert.equal(loadHideCurrentUrl(exported), false);
    assert.doesNotThrow(() =>
      validateManifest({ ...manifest, settings: addressSettings }),
    );
    assert.throws(() =>
      validateManifest({
        ...manifest,
        settings: [{ ...addressSettings[0], default: "true" }],
      }),
    );
  } finally {
    globalThis.localStorage = previous;
  }
});
