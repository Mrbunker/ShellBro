import {
  normalizeSiteRule,
  readSiteRules,
  savePreviewSiteRule,
  removePreviewSiteRule,
} from "./site-rules.js";
export { readSiteRules } from "./site-rules.js";
import { invoke, isTauri } from "@tauri-apps/api/core";
import styleScript from "./host/site-css.js?raw";
export function siteStyleScript(rules, origin) {
  return `${styleScript}\nwindow.__shellBroSiteStyles.apply(${JSON.stringify(rules)},${JSON.stringify(origin)});`;
}
export function createSiteSettingsService() {
  return {
    list: () =>
      isTauri()
        ? invoke("get_site_settings")
        : Promise.resolve(readSiteRules()),
    save: async (input, previousDomain) => {
      const rule = normalizeSiteRule(input);
      if (isTauri())
        return invoke("save_site_setting", {
          rule,
          previousDomain: previousDomain || null,
        });
      return savePreviewSiteRule(rule, previousDomain);
    },
    remove: async (domain) => {
      if (isTauri()) return invoke("delete_site_setting", { domain });
      removePreviewSiteRule(domain);
    },
  };
}
