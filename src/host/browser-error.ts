import type { SetOverlay } from "../types.ts";
export function createBrowserError(root: HTMLElement, setOverlay: SetOverlay) {
  let error: { message: string; kind: string } | undefined;
  function mount() {
    const content = root.querySelector("[data-native-content]");
    if (!content) return;
    content.querySelector(".browser-error-page")?.remove();
    if (!error) return;
    const page = document.createElement("section");
    page.className = "browser-error-page";
    page.setAttribute("role", "alert");
    const heading = document.createElement("h2");
    heading.textContent = "无法显示页面";
    const details = document.createElement("p");
    details.textContent = error.message;
    page.append(heading, details);
    content.append(page);
  }
  function show(message: unknown, kind = "browser") {
    error = { message: String(message), kind };
    mount();
    void setOverlay("browser-error", true).catch(console.error);
  }
  async function clear(kind?: string) {
    if (!error || (kind && error.kind !== kind)) return;
    error = undefined;
    mount();
    await setOverlay("browser-error", false);
  }
  return { mount, show, clear };
}
