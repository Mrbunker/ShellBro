import type { SiteRule, SiteRuleInput } from "./types.ts";
import {
  normalizeSiteRule,
  readSiteRules,
  resolveSiteCss,
  savePreviewSiteRule,
  removePreviewSiteRule,
} from "./site-rules.ts";
export { readSiteRules } from "./site-rules.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import styleScript from "./host/site-css.ts?raw";
export function siteStyleScript(
  rules: SiteRule[],
  url: URL,
  homeOrigin: string,
) {
  const css = resolveSiteCss(rules, url, homeOrigin);
  return `${styleScript}\nif (location.href === ${JSON.stringify(url.href)}) window.__shellBroSiteStyles.apply(${JSON.stringify(css)});`;
}
export function createSiteSettingsService() {
  return {
    list: () =>
      isTauri()
        ? invoke<SiteRule[]>("get_site_settings")
        : Promise.resolve(readSiteRules()),
    save: async (input: SiteRuleInput, previousDomain?: string) => {
      const rule = normalizeSiteRule(input);
      if (isTauri())
        return invoke<SiteRule>("save_site_setting", {
          rule,
          previousDomain: previousDomain || null,
        });
      return savePreviewSiteRule(rule, previousDomain);
    },
    remove: async (domain: string) => {
      if (isTauri()) return invoke<void>("delete_site_setting", { domain });
      removePreviewSiteRule(domain);
    },
  };
}
