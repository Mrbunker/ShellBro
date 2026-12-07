import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const script = readFileSync(
  new URL("../src-tauri/src/url_policy.js", import.meta.url),
  "utf8",
);
function fixture(mode) {
  const handlers = {},
    opened = [],
    window = {
      __shellBrowserOpenMode: mode,
      frames: [],
      open: (url) => opened.push(url),
      addEventListener: (type, fn) => (handlers[type] = fn),
    };
  vm.runInNewContext(script, {
    window,
    document: {
      baseURI: "https://example.com/page",
      addEventListener: (type, fn) => (handlers[type] = fn),
    },
    location: { href: "https://example.com/page" },
    URL,
  });
  const click = (href, attributes = [], options = {}) => {
    let prevented = false;
    handlers.click({
      button: 0,
      altKey: false,
      composedPath: () => [
        {
          tagName: "A",
          href,
          hasAttribute: (name) => attributes.includes(name),
        },
      ],
      preventDefault: () => (prevented = true),
      stopImmediatePropagation: () => {},
      ...options,
    });
    return prevented;
  };
  return { click, opened, handlers, window };
}
test("external opening handles user link clicks while keeping anchors and downloads in the page", () => {
  const f = fixture("external");
  assert.equal(f.click("https://example.com/other"), true);
  assert.deepEqual(f.opened, ["https://example.com/other"]);
  assert.equal(f.click("https://example.com/page#bottom"), false);
  assert.equal(f.click("https://example.com/file", ["download"]), false);
  assert.equal(f.click("mailto:person@example.com"), false);
  assert.equal(f.click("https://example.com/alt", [], { altKey: true }), false);
  assert.equal(f.opened.length, 1);
});
test("in-app mode preserves ordinary navigation; live mode changes propagate to child frames", () => {
  const f = fixture("app");
  assert.equal(f.click("https://example.com/other"), false);
  const messages = [];
  f.window.frames.push({ postMessage: (data) => messages.push(data) });
  f.handlers.message({
    data: { type: "shell-browser-open-mode", mode: "external" },
  });
  assert.equal(f.click("https://example.com/other"), true);
  assert.equal(messages[0].mode, "external");
  f.handlers.message({
    data: { type: "shell-browser-open-mode", mode: "invalid" },
  });
  assert.equal(f.window.__shellBrowserOpenMode, "external");
});
