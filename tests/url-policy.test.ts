import type { OpenMode } from "../src/types.ts";
interface ModeMessage {
  type: string;
  mode: string;
}
interface ClickEvent {
  button: number;
  altKey: boolean;
  composedPath: () => {
    tagName: string;
    href: string;
    hasAttribute: (name: string) => boolean;
  }[];
  preventDefault: () => void;
  stopImmediatePropagation: () => void;
}
import test from "node:test";
import assert from "node:assert/strict";
import { compilePageScript } from "../scripts/page-script.ts";
import vm from "node:vm";
const script = await compilePageScript("url-policy");
function fixture(mode: OpenMode) {
  const handlers: {
      click?: (event: ClickEvent) => void;
      message?: (event: { data: ModeMessage }) => void;
    } = {},
    opened: string[] = [],
    window = {
      __shellBrowserOpenMode: mode,
      frames: [] as { postMessage: (data: ModeMessage) => void }[],
      open: (url: string) => opened.push(url),
      addEventListener: (
        type: "message",
        fn: (event: { data: ModeMessage }) => void,
      ) => (handlers[type] = fn),
    };
  vm.runInNewContext(script, {
    window,
    document: {
      baseURI: "https://example.com/page",
      addEventListener: (type: "click", fn: (event: ClickEvent) => void) =>
        (handlers[type] = fn),
    },
    location: { href: "https://example.com/page" },
    URL,
  });
  const click = (
    href: string,
    attributes: string[] = [],
    options: Partial<ClickEvent> = {},
  ) => {
    let prevented = false;
    handlers.click!({
      button: 0,
      altKey: false,
      composedPath: () => [
        {
          tagName: "A",
          href,
          hasAttribute: (name: string) => attributes.includes(name),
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
  const messages: ModeMessage[] = [];
  f.window.frames.push({ postMessage: (data) => messages.push(data) });
  f.handlers.message!({
    data: { type: "shell-browser-open-mode", mode: "external" },
  });
  assert.equal(f.click("https://example.com/other"), true);
  assert.equal(messages[0].mode, "external");
  f.handlers.message!({
    data: { type: "shell-browser-open-mode", mode: "invalid" },
  });
  assert.equal(f.window.__shellBrowserOpenMode, "external");
});
