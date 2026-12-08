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
  function apply(css: string) {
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
      const parent = document.head || document.documentElement;
      if (!parent) return;
      element = document.createElement("style");
      element.textContent = css;
      parent.append(element);
    }
    applied = css;
  }
  window.__shellBroSiteStyles = { apply, clear };
})();
