import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "./storage.ts";
import {
  displayAddress,
  loadHideCurrentUrl,
  saveHideCurrentUrl,
  migrateLegacyAddressDisplay,
} from "../src/address-display.ts";

function withStorage(run: () => void) {
  const previous = globalThis.localStorage;
  globalThis.localStorage = createStorage();
  try {
    run();
  } finally {
    globalThis.localStorage = previous;
  }
}

test("URL visibility is shared across themes and persists explicit changes", () =>
  withStorage(() => {
    localStorage.setItem(
      "shell-browser.plugin.wechat.settings",
      JSON.stringify({ hideCurrentUrl: true }),
    );
    localStorage.setItem(
      "shell-browser.plugin.minimal.settings",
      JSON.stringify({ hideCurrentUrl: false }),
    );
    migrateLegacyAddressDisplay("wechat");
    assert.equal(loadHideCurrentUrl(), true);
    assert.equal(
      displayAddress("https://example.com/", loadHideCurrentUrl()),
      "",
    );
    migrateLegacyAddressDisplay("minimal");
    assert.equal(loadHideCurrentUrl(), true);
    saveHideCurrentUrl(false);
    migrateLegacyAddressDisplay("wechat");
    assert.equal(loadHideCurrentUrl(), false);
    assert.equal(
      displayAddress("https://example.com/", loadHideCurrentUrl()),
      "https://example.com/",
    );
  }));

test("an existing global choice takes precedence over old plugin preferences", () =>
  withStorage(() => {
    saveHideCurrentUrl(false);
    localStorage.setItem(
      "shell-browser.plugin.paper.settings",
      JSON.stringify({ hideCurrentUrl: true }),
    );
    migrateLegacyAddressDisplay("paper");
    assert.equal(loadHideCurrentUrl(), false);
  }));

test("missing or malformed old preferences initialize one global default", () =>
  withStorage(() => {
    localStorage.setItem("shell-browser.plugin.wechat.settings", "[");
    migrateLegacyAddressDisplay("wechat");
    assert.equal(loadHideCurrentUrl(), false);
    assert.equal(
      localStorage.getItem("shell-browser.hide-current-url"),
      "false",
    );
    localStorage.setItem(
      "shell-browser.plugin.feishu.settings",
      JSON.stringify({ hideCurrentUrl: true }),
    );
    migrateLegacyAddressDisplay("feishu");
    assert.equal(loadHideCurrentUrl(), false);
  }));
