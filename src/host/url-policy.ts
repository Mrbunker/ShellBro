(() => {
  if (window.__shellBrowserLinkHandler) return;
  window.__shellBrowserLinkHandler = true;
  document.addEventListener(
    "click",
    (event) => {
      if (
        window.__shellBrowserOpenMode !== "external" ||
        event.button !== 0 ||
        event.altKey
      )
        return;
      const link = event
        .composedPath()
        .find(
          (node): node is HTMLAnchorElement =>
            "tagName" in node &&
            node.tagName === "A" &&
            "href" in node &&
            !!node.href,
        );
      if (!link || link.hasAttribute("download")) return;
      const url = new URL(link.href, document.baseURI),
        current = new URL(location.href);
      if (!["http:", "https:"].includes(url.protocol)) return;
      const target = new URL(url);
      target.hash = "";
      current.hash = "";
      if (target.href === current.href) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.open(url.href, "_blank", "noopener");
    },
    true,
  );
  window.addEventListener("message", (event) => {
    if (
      event.data?.type !== "shell-browser-open-mode" ||
      !["app", "external"].includes(event.data.mode)
    )
      return;
    window.__shellBrowserOpenMode = event.data.mode;
    for (let index = 0; index < window.frames.length; index++)
      window.frames[index].postMessage(event.data, "*");
  });
})();
