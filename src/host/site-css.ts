import type { SiteRuleInput } from "../types.ts";
(() => {
  if (window.__shellBroSiteStyles) return;
  let sheet: CSSStyleSheet | undefined,
    element: HTMLStyleElement | undefined,
    applied = "";
  function clear() {
    if (sheet)
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (item) => item !== sheet,
      );
    element?.remove();
    sheet = undefined;
    element = undefined;
    applied = "";
  }
  function apply(rules: SiteRuleInput[], homeOrigin: string) {
    const internal =
      location.protocol === "tauri:" ||
      location.hostname === "tauri.localhost" ||
      (location.origin === homeOrigin &&
        ["/start.html", "/history.html"].includes(location.pathname));
    const host = location.hostname.toLowerCase().replace(/\.$/, "");
    const rule = internal
      ? null
      : rules
          .filter(
            (rule) =>
              rule.enabled &&
              (host === rule.domain ||
                (rule.includeSubdomains && host.endsWith(`.${rule.domain}`))),
          )
          .sort((a, b) => b.domain.length - a.domain.length)[0];
    const css = rule?.css || "";
    if (
      css === applied &&
      (!css ||
        (sheet && document.adoptedStyleSheets.includes(sheet)) ||
        element?.isConnected)
    )
      return;
    clear();
    if (!css) return;
    if (
      typeof CSSStyleSheet === "function" &&
      "replaceSync" in CSSStyleSheet.prototype &&
      "adoptedStyleSheets" in document
    ) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } else {
      element = document.createElement("style");
      element.textContent = css;
      (document.head || document.documentElement).append(element);
    }
    applied = css;
  }
  window.__shellBroSiteStyles = { apply, clear };
})();
