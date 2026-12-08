import defaults from "../src/site-settings-defaults.json" with { type: "json" };
import type { SiteRuleInput } from "../src/types.ts";
import { createStorage } from "./storage.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { compilePageScript } from "../scripts/page-script.ts";
const source = await compilePageScript("site-css");
import vm from "node:vm";
import {
  normalizeSiteRule,
  siteRuleForUserAgent,
  readSiteRules,
  resolveSiteCss,
  savePreviewSiteRule,
  removePreviewSiteRule,
} from "../src/site-rules.ts";

test("quick UA choices preserve CSS and isolate inherited rules to the current host", () => {
  const parent = normalizeSiteRule({
    domain: "x.com",
    css: "body{color:red}",
    ua: "Custom/1",
    uaMode: "mobile",
    includeSubdomains: true,
  });
  const switched = siteRuleForUserAgent(
    [parent],
    "https://x.com/home",
    "desktop",
  );
  assert.deepEqual(switched, { ...parent, uaMode: "desktop" });
  assert.deepEqual(
    siteRuleForUserAgent([switched], "https://x.com/home", "mobile"),
    parent,
  );
  const child = siteRuleForUserAgent(
    [parent],
    "https://sub.x.com/home",
    "desktop",
  );
  assert.equal(child.css, "");
  assert.equal(child.inheritCss, true);
  assert.equal(child.ua, "");
  const url = new URL("https://sub.x.com/home");
  assert.equal(resolveSiteCss([parent, child], url, ""), parent.css);
  assert.equal(
    resolveSiteCss([{ ...parent, css: "updated" }, child], url, ""),
    "updated",
  );
  assert.equal(
    resolveSiteCss([{ ...parent, enabled: false }, child], url, ""),
    "",
  );
  assert.equal(
    resolveSiteCss([parent, { ...child, inheritCss: false }], url, ""),
    "",
  );
  assert.equal(child.domain, "sub.x.com");
  assert.equal(child.includeSubdomains, false);
  assert.equal(parent.uaMode, "mobile");
  const disabled = { ...parent, enabled: false };
  assert.equal(
    siteRuleForUserAgent([disabled], "https://x.com", "desktop").css,
    parent.css,
  );
  const unrelated = siteRuleForUserAgent(
    [parent],
    "https://notx.com",
    "mobile",
  );
  assert.equal(unrelated.css, "");
  assert.equal(unrelated.uaMode, "mobile");
  assert.throws(() =>
    siteRuleForUserAgent([], "file:///tmp/page.html", "mobile"),
  );
});
test("website settings normalize domains and reject malformed UA without overwriting saved rules", () => {
  const original = globalThis.localStorage,
    values = new Map([
      [
        "shell-browser.site-settings-initialized-examples",
        JSON.stringify(defaults.map((rule) => rule.domain)),
      ],
    ]);
  globalThis.localStorage = createStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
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
test("website toggles and edits preserve position while new rules append", () => {
  const original = globalThis.localStorage;
  const values = new Map<string, string>([
    [
      "shell-browser.site-settings-initialized-examples",
      JSON.stringify(defaults.map((rule) => rule.domain)),
    ],
  ]);
  globalThis.localStorage = createStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  try {
    const first = savePreviewSiteRule({ domain: "a.com" });
    savePreviewSiteRule({ domain: "b.com" });
    savePreviewSiteRule({ domain: "c.com" });
    savePreviewSiteRule({ ...first, enabled: false }, first.domain);
    assert.deepEqual(
      readSiteRules().map((item) => item.domain),
      ["a.com", "b.com", "c.com"],
    );
    assert.equal(readSiteRules()[0].enabled, false);
    savePreviewSiteRule({ ...first, css: "body{color:red}" });
    assert.deepEqual(
      readSiteRules().map((item) => item.domain),
      ["a.com", "b.com", "c.com"],
    );
    savePreviewSiteRule({ ...first, domain: "c.com" }, first.domain);
    assert.deepEqual(
      readSiteRules().map((item) => item.domain),
      ["c.com", "b.com"],
    );
    savePreviewSiteRule({ domain: "d.com" });
    assert.deepEqual(
      readSiteRules().map((item) => item.domain),
      ["c.com", "b.com", "d.com"],
    );
  } finally {
    globalThis.localStorage = original;
  }
});
test("website examples initialize once, preserve user rules and stay deleted", () => {
  const original = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = createStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  try {
    const [example] = readSiteRules();
    assert.equal(example.domain, "xiaohongshu.com");
    assert.equal(example.uaMode, "inherit");
    assert.equal(example.includeSubdomains, true);
    assert.match(example.css, /a#link-guide\[href="\/explore"\]/);
    assert.match(example.css, /visibility: hidden !important/);
    assert.equal(readSiteRules().length, defaults.length);
    assert.equal(
      readSiteRules().find((rule) => rule.domain === "x.com")!.uaMode,
      "mobile",
    );
    assert.equal(
      readSiteRules().find((rule) => rule.domain === "discord.com")!.uaMode,
      "mobile",
    );
    const futunn = readSiteRules().find(
      (rule) => rule.domain === "futunn.com",
    )!;
    assert.equal(futunn.uaMode, "mobile");
    assert.equal(futunn.includeSubdomains, true);
    assert.match(futunn.css, /body\.mobile #hk-cs-openappbtn/);
    assert.match(futunn.css, /aria-label="futuhklogo"/);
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
test("X default CSS upgrades without changing UA or custom styles", () => {
  const original = globalThis.localStorage;
  const legacy = {
    domain: "x.com",
    css: '/* 示例：隐藏 X 左侧导航、右侧栏及底部导航 */\nheader[role="banner"],\n[data-testid="sidebarColumn"],\n[data-testid="BottomBar"] {\n  display: none !important;\n}\n\n/* 主内容居中 */\n[data-testid="primaryColumn"] {\n  margin-inline: auto !important;\n}',
    uaMode: "mobile",
    ua: "",
    enabled: false,
    includeSubdomains: true,
  };
  const values = new Map<string, string>([
    ["shell-browser.site-settings", JSON.stringify([legacy])],
    [
      "shell-browser.site-settings-initialized-examples",
      JSON.stringify(defaults.map((rule) => rule.domain)),
    ],
  ]);
  globalThis.localStorage = createStorage({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  try {
    const upgraded = readSiteRules()[0];
    assert.match(upgraded.css, /TopNavBar/);
    assert.deepEqual({ ...upgraded, css: legacy.css }, legacy);
    assert.deepEqual(readSiteRules(), [upgraded]);
    const custom = { ...legacy, css: legacy.css + "\n/* user styling */" };
    values.set("shell-browser.site-settings", JSON.stringify([custom]));
    assert.deepEqual(readSiteRules(), [custom]);
    removePreviewSiteRule("x.com");
    assert.deepEqual(readSiteRules(), []);
  } finally {
    globalThis.localStorage = original;
  }
});
function fixture(host = "www.example.com", path = "/") {
  class Sheet {
    css = "";
    replaceSync(css: string) {
      this.css = css;
    }
  }
  const original = { css: "website" };
  const document = { adoptedStyleSheets: [original] };
  const window: Pick<Window, "__shellBroSiteStyles"> = {};
  const url = new URL(`https://${host}${path}`);
  vm.runInNewContext(source, {
    window,
    document,
    CSSStyleSheet: Sheet,
  });
  return {
    apply: (rules: SiteRuleInput[], origin: string) =>
      window.__shellBroSiteStyles!.apply(resolveSiteCss(rules, url, origin)),
    document,
    original,
  };
}
const rule = (
  domain: string,
  css: string,
  more: Partial<SiteRuleInput> = {},
) => ({
  domain,
  css,
  enabled: true,
  includeSubdomains: false,
  ...more,
});
test("site CSS picks the most specific rule and removes only its own stylesheet", () => {
  const f = fixture();
  f.apply(
    [
      rule("example.com", "parent", { includeSubdomains: true }),
      rule("www.example.com", "specific"),
    ],
    "",
  );
  assert.equal(f.document.adoptedStyleSheets.length, 2);
  assert.equal(f.document.adoptedStyleSheets[1].css, "specific");
  f.apply(
    [
      rule("example.com", "parent", { includeSubdomains: true }),
      rule("www.example.com", "specific", { enabled: false }),
    ],
    "",
  );
  assert.equal(f.document.adoptedStyleSheets[1].css, "parent");
  f.apply([], "");
  assert.equal(f.document.adoptedStyleSheets.length, 1);
  assert.equal(f.document.adoptedStyleSheets[0], f.original);
});
test("site rules respect subdomain boundaries and leave the local conversation alone", () => {
  const f = fixture("notexample.com");
  f.apply([rule("example.com", "bad", { includeSubdomains: true })], "");
  assert.equal(f.document.adoptedStyleSheets.length, 1);
  const g = fixture("example.com");
  g.apply([rule("example.com", "good")], "");
  assert.equal(g.document.adoptedStyleSheets[1].css, "good");
  const h = fixture("localhost", "/start.html");
  h.apply([rule("localhost", "bad")], "https://localhost");
  assert.equal(h.document.adoptedStyleSheets.length, 1);
});

test("website UA choices preserve custom text while switching presets", () => {
  const base = { domain: "example.com", ua: "Remembered/1", css: "" };
  assert.equal(normalizeSiteRule(base).uaMode, "custom");
  for (const uaMode of ["inherit", "desktop", "mobile", "custom"] as const) {
    const value = normalizeSiteRule({ ...base, uaMode });
    assert.equal(value.uaMode, uaMode);
    assert.equal(value.ua, "Remembered/1");
  }
  assert.equal(normalizeSiteRule({ domain: "example.com" }).uaMode, "inherit");
  assert.throws(() => normalizeSiteRule({ ...base, uaMode: "custom", ua: "" }));
});
