import { validateCustomUserAgent } from "./user-agent.js";
import defaults from "./site-settings-defaults.json" with { type: "json" };
const KEY = "shell-browser.site-settings";
const DEFAULTS_KEY = "shell-browser.site-settings-initialized-examples";
const LEGACY_XHS_CSS =
  '/* 示例：隐藏小红书的发现入口 */\na#link-guide[href="/explore"] {\n  display: none !important;\n}';
export function siteUaMode(input) {
  return input.uaMode ?? (input.ua?.trim() ? "custom" : "inherit");
}
export function normalizeSiteRule(input) {
  const value = input.domain.trim();
  const url = new URL(value.includes("://") ? value : `https://${value}`);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.hostname.includes("*")
  )
    throw new Error("请输入正确的域名或 http/https 网址");
  const uaMode = siteUaMode(input);
  if (!["inherit", "desktop", "mobile", "custom"].includes(uaMode))
    throw new Error("网站 UA 模式不正确");
  const ua = validateCustomUserAgent(input.ua || "", uaMode === "custom"),
    css = input.css || "";
  if (new TextEncoder().encode(css).length > 262144)
    throw new Error("自定义 CSS 最大为 256KB");
  const domain = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!domain) throw new Error("请输入正确的域名或网址");
  return {
    domain,
    ua,
    uaMode,
    css,
    enabled: input.enabled ?? true,
    includeSubdomains: input.includeSubdomains ?? false,
  };
}
export function readSiteRules() {
  try {
    const values = JSON.parse(localStorage.getItem(KEY)) || [];
    const rules = Array.isArray(values) ? values : [];
    const stored = JSON.parse(localStorage.getItem(DEFAULTS_KEY)) || [];
    const initialized = Array.isArray(stored) ? stored : [];
    let changed = false;
    for (const example of defaults) {
      const existing = rules.find((rule) => rule.domain === example.domain);
      if (
        example.domain === "xiaohongshu.com" &&
        existing?.css === LEGACY_XHS_CSS
      ) {
        existing.css = example.css;
        changed = true;
      }
      if (initialized.includes(example.domain)) continue;
      if (!rules.some((rule) => rule.domain === example.domain))
        rules.push({ ...example });
      initialized.push(example.domain);
      changed = true;
    }
    if (changed) {
      localStorage.setItem(KEY, JSON.stringify(rules));
      localStorage.setItem(DEFAULTS_KEY, JSON.stringify(initialized));
    }
    return rules;
  } catch {
    return [];
  }
}
export function savePreviewSiteRule(input, previousDomain) {
  const rule = normalizeSiteRule(input);
  const values = readSiteRules().filter(
    (item) => item.domain !== rule.domain && item.domain !== previousDomain,
  );
  values.push(rule);
  if (values.length > 100) throw new Error("最多支持 100 个网站设置");
  localStorage.setItem(KEY, JSON.stringify(values));
  return rule;
}
export function removePreviewSiteRule(domain) {
  localStorage.setItem(
    KEY,
    JSON.stringify(readSiteRules().filter((rule) => rule.domain !== domain)),
  );
}
