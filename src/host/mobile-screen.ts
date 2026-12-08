import type { SiteRuleInput } from "../types.ts";
/*shell-bro-mobile-screen*/
(() => {
  if (window.__shellBroMobileScreen) return;
  const dimensions = [
    ["width", "innerWidth"],
    ["availWidth", "innerWidth"],
    ["height", "innerHeight"],
    ["availHeight", "innerHeight"],
  ] as const;
  const original = new Map(
    dimensions.map(([key]) => [
      key,
      Object.getOwnPropertyDescriptor(screen, key),
    ]),
  );
  let active = false;
  let lastWidth = screen.width;
  let lastHeight = screen.height;
  function apply(
    rules: SiteRuleInput[],
    globalAgent: string,
    homeOrigin: string,
  ) {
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
    const mode = rule?.uaMode || (rule?.ua?.trim() ? "custom" : "inherit");
    const agent =
      mode === "mobile"
        ? "Mobile"
        : mode === "desktop"
          ? "Desktop"
          : mode === "custom"
            ? rule?.ua
            : globalAgent;
    const mobile = !internal && /Mobi|Android|iPhone|iPad/i.test(agent || "");
    const changed = mobile !== active;
    for (const [property, dimension] of changed ? dimensions : []) {
      if (mobile) {
        // Read the current CSS viewport on every access, including zoom and
        // both growing and shrinking windows. No fixed device width.
        Object.defineProperty(screen, property, {
          configurable: true,
          enumerable: true,
          get: () => window[dimension],
        });
      } else if (original.get(property)) {
        Object.defineProperty(screen, property, original.get(property)!);
      } else {
        Reflect.deleteProperty(screen, property);
      }
    }
    const width = screen.width;
    const height = screen.height;
    // A site's viewport metadata can settle after its layout code has read
    // the initial screen size. Notify it once when the loaded page is ready.
    if (
      (mobile || active) &&
      document.readyState !== "loading" &&
      (changed || width !== lastWidth || height !== lastHeight)
    ) {
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    }
    active = mobile;
    lastWidth = width;
    lastHeight = height;
  }
  window.__shellBroMobileScreen = { apply };
})();
