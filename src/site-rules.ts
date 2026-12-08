import type { SiteRule, SiteRuleInput } from "./types.ts";
import { validateCustomUserAgent } from "./user-agent.ts";
import defaults from "./site-settings-defaults.json" with { type: "json" };
const KEY = "shell-browser.site-settings";
const DEFAULTS_KEY = "shell-browser.site-settings-initialized-examples";
const LEGACY_XHS_CSS =
  '/* 示例：隐藏小红书的发现入口 */\na#link-guide[href="/explore"] {\n  display: none !important;\n}';
const LEGACY_X_CSS =
  '/* 示例：隐藏 X 左侧导航、右侧栏及底部导航 */\nheader[role="banner"],\n[data-testid="sidebarColumn"],\n[data-testid="BottomBar"] {\n  display: none !important;\n}\n\n/* 主内容居中 */\n[data-testid="primaryColumn"] {\n  margin-inline: auto !important;\n}';
export function siteUaMode(input: SiteRuleInput) {
  return input.uaMode ?? (input.ua?.trim() ? "custom" : "inherit");
}
export function normalizeSiteRule(input: SiteRuleInput): SiteRule {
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
    ...(input.inheritCss === true && { inheritCss: true }),
    enabled: input.enabled ?? true,
    includeSubdomains: input.includeSubdomains ?? false,
  };
}
export function siteRuleForUserAgent(
  rules: SiteRule[],
  address: string,
  mode: "desktop" | "mobile",
): SiteRule {
  const url = new URL(address);
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("当前页面不支持网站 UA 设置");
  const domain = url.hostname.toLowerCase().replace(/\.$/, "");
  const existing = rules.find((rule) => rule.domain === domain);
  return normalizeSiteRule({
    ...(existing ?? { inheritCss: true }),
    domain,
    uaMode: mode,
    enabled: true,
    includeSubdomains: existing?.includeSubdomains ?? false,
  });
}
export function resolveSiteCss(
  rules: SiteRuleInput[],
  url: URL,
  homeOrigin: string,
) {
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.hostname === "tauri.localhost" ||
    (url.origin === homeOrigin &&
      ["/start.html", "/history.html"].includes(url.pathname))
  )
    return "";
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  return (
    rules
      .filter(
        (rule) =>
          rule.enabled &&
          !rule.inheritCss &&
          (host === rule.domain ||
            (rule.includeSubdomains && host.endsWith(`.${rule.domain}`))),
      )
      .sort((a, b) => b.domain.length - a.domain.length)[0]?.css ?? ""
  );
}
export function readSiteRules(): SiteRule[] {
  try {
    const values = JSON.parse(localStorage.getItem(KEY) ?? "null") || [];
    const rules = Array.isArray(values) ? values : [];
    const stored =
      JSON.parse(localStorage.getItem(DEFAULTS_KEY) ?? "null") || [];
    const initialized = Array.isArray(stored) ? stored : [];
    let changed = false;
    for (const example of defaults) {
      const existing = rules.find((rule) => rule.domain === example.domain);
      if (
        (example.domain === "xiaohongshu.com" &&
          existing?.css === LEGACY_XHS_CSS) ||
        (example.domain === "x.com" && existing?.css === LEGACY_X_CSS)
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
export function savePreviewSiteRule(
  input: SiteRuleInput,
  previousDomain?: string,
) {
  const rule = normalizeSiteRule(input);
  const current = readSiteRules();
  const previousIndex = previousDomain
    ? current.findIndex((item) => item.domain === previousDomain)
    : -1;
  const index =
    previousIndex >= 0
      ? previousIndex
      : current.findIndex((item) => item.domain === rule.domain);
  const values = current.flatMap((item, position) =>
    position === index
      ? [rule]
      : item.domain === rule.domain || item.domain === previousDomain
        ? []
        : [item],
  );
  if (index < 0) values.push(rule);
  if (values.length > 100) throw new Error("最多支持 100 个网站设置");
  localStorage.setItem(KEY, JSON.stringify(values));
  return rule;
}
export function removePreviewSiteRule(domain: string) {
  localStorage.setItem(
    KEY,
    JSON.stringify(readSiteRules().filter((rule) => rule.domain !== domain)),
  );
}
