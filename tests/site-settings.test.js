import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  normalizeSiteRule,
  readSiteRules,
  savePreviewSiteRule,
  removePreviewSiteRule,
} from "../src/site-rules.js";

test("website settings normalize domains and reject malformed UA without overwriting saved rules", () => {
  const original = globalThis.localStorage,
    values = new Map([
      [
        "shell-browser.site-settings-initialized-examples",
        JSON.stringify(["xiaohongshu.com", "x.com"]),
      ],
    ]);
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const saved = savePreviewSiteRule({
      domain: "https://EXAMPLE.com/path",
      css: "body{color:red}",
      ua: " Custom/1 ",
    });
    assert.equal(saved.domain, "example.com");
    assert.equal(saved.ua, "Custom/1");
    assert.throws(() =>
      savePreviewSiteRule({ ...saved, ua: "bad\r\nHeader:1" }),
    );
    assert.throws(() => normalizeSiteRule({ domain: "*.example.com" }));
    assert.throws(() => normalizeSiteRule({ domain: "." }));
    assert.deepEqual(readSiteRules(), [saved]);
    const edited = savePreviewSiteRule(
      { ...saved, domain: "www.example.com", enabled: false },
      saved.domain,
    );
    assert.deepEqual(readSiteRules(), [edited]);
    removePreviewSiteRule(edited.domain);
    assert.deepEqual(readSiteRules(), []);
  } finally {
    globalThis.localStorage = original;
  }
});
test("website examples initialize once, preserve user rules and stay deleted", () => {
  const original = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  try {
    const [example] = readSiteRules();
    assert.equal(example.domain, "xiaohongshu.com");
    assert.equal(example.uaMode, "inherit");
    assert.equal(example.includeSubdomains, true);
    assert.match(example.css, /a#link-guide\[href="\/explore"\]/);
    assert.match(example.css, /visibility: hidden !important/);
    assert.equal(readSiteRules().length, 2);
    for (const rule of readSiteRules()) removePreviewSiteRule(rule.domain);
    assert.deepEqual(readSiteRules(), []);

    const existing = {
      ...example,
      css: "body { color: red; }",
      enabled: false,
    };
    values.clear();
    values.set("shell-browser.site-settings-examples-initialized", "true");
    values.set("shell-browser.site-settings", JSON.stringify([existing]));
    assert.deepEqual(
      readSiteRules().find((rule) => rule.domain === existing.domain),
      existing,
    );
    values.set(
      "shell-browser.site-settings",
      JSON.stringify([
        {
          ...example,
          css: '/* 示例：隐藏小红书的发现入口 */\na#link-guide[href="/explore"] {\n  display: none !important;\n}',
          enabled: false,
        },
      ]),
    );
    const migrated = readSiteRules()[0];
    assert.equal(migrated.css, example.css);
    assert.equal(migrated.enabled, false);
    assert.equal(
      JSON.parse(values.get("shell-browser.site-settings"))[0].css,
      example.css,
    );
  } finally {
    globalThis.localStorage = original;
  }
});
function fixture(host = "www.example.com", path = "/") {
  class Sheet {
    replaceSync(css) {
      this.css = css;
    }
  }
  const original = { css: "website" };
  const document = { adoptedStyleSheets: [original] };
  const window = {};
  vm.runInNewContext(
    readFileSync(new URL("../src/host/site-css.js", import.meta.url), "utf8"),
    {
      window,
      document,
      CSSStyleSheet: Sheet,
      location: {
        protocol: "https:",
        hostname: host,
        pathname: path,
        origin: `https://${host}`,
      },
    },
  );
  return { api: window.__shellBroSiteStyles, document, original };
}
const rule = (domain, css, more = {}) => ({
  domain,
  css,
  enabled: true,
  includeSubdomains: false,
  ...more,
});
test("site CSS picks the most specific rule and removes only its own stylesheet", () => {
  const f = fixture();
  f.api.apply(
    [
      rule("example.com", "parent", { includeSubdomains: true }),
      rule("www.example.com", "specific"),
    ],
    "",
  );
  assert.equal(f.document.adoptedStyleSheets.length, 2);
  assert.equal(f.document.adoptedStyleSheets[1].css, "specific");
  f.api.apply(
    [
      rule("example.com", "parent", { includeSubdomains: true }),
      rule("www.example.com", "specific", { enabled: false }),
    ],
    "",
  );
  assert.equal(f.document.adoptedStyleSheets[1].css, "parent");
  f.api.apply([], "");
  assert.equal(f.document.adoptedStyleSheets.length, 1);
  assert.equal(f.document.adoptedStyleSheets[0], f.original);
});
test("site rules respect subdomain boundaries and leave the local conversation alone", () => {
  const f = fixture("notexample.com");
  f.api.apply([rule("example.com", "bad", { includeSubdomains: true })], "");
  assert.equal(f.document.adoptedStyleSheets.length, 1);
  const g = fixture("example.com");
  g.api.apply([rule("example.com", "good")], "");
  assert.equal(g.document.adoptedStyleSheets[1].css, "good");
  const h = fixture("localhost", "/start.html");
  h.api.apply([rule("localhost", "bad")], "https://localhost");
  assert.equal(h.document.adoptedStyleSheets.length, 1);
});

test("website UA choices preserve custom text while switching presets", () => {
  const base = { domain: "example.com", ua: "Remembered/1", css: "" };
  assert.equal(normalizeSiteRule(base).uaMode, "custom");
  for (const uaMode of ["inherit", "desktop", "mobile", "custom"]) {
    const value = normalizeSiteRule({ ...base, uaMode });
    assert.equal(value.uaMode, uaMode);
    assert.equal(value.ua, "Remembered/1");
  }
  assert.equal(normalizeSiteRule({ domain: "example.com" }).uaMode, "inherit");
  assert.throws(() => normalizeSiteRule({ ...base, uaMode: "custom", ua: "" }));
});
