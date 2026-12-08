import type { ThemeMountContext } from "../../types.ts";
import { requireElement } from "../../dom.ts";
import { shuffleContactNodes } from "./contact-order.ts";
import { startBackgroundRefresh } from "../../host/background-refresh.ts";
import { loadPreferences, savePreferences } from "../../preferences.ts";

export function mountWechatShell({
  root,
  signal,
  scheduleBounds,
  onSettingsChange = () => {},
}: ThemeMountContext) {
  let preferences = loadPreferences();
  function availableContactsWidth() {
    const railWidth = requireElement(root, ".wc-rail").getBoundingClientRect()
      .width;
    return Math.max(220, innerWidth - railWidth - preferences.panelGap - 390);
  }
  function updatePreferences(value: Parameters<typeof savePreferences>[0]) {
    preferences = savePreferences(value);
    applyLayout();
    scheduleBounds();
  }
  function applyLayout() {
    const shell = root.querySelector<HTMLElement>(".wechat-shell");
    if (!shell) return;
    const available = availableContactsWidth();
    const width = Math.min(preferences.contactsWidth, available);
    shell.style.setProperty("--contacts-width", `${width}px`);
    shell.style.setProperty("--panel-gap", `${preferences.panelGap}px`);
    root
      .querySelector("#contact-splitter")
      ?.setAttribute("aria-valuenow", String(Math.round(width)));
  }

  function attachSplitter(splitter: HTMLElement | null, signal: AbortSignal) {
    if (!splitter) return;
    let dragging: { x: number; width: number } | undefined;
    const finish = () => {
      if (!dragging) return;
      dragging = undefined;
      document.body.classList.remove("resizing");
      savePreferences(preferences);
      onSettingsChange();
    };
    splitter.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        dragging = {
          x: event.clientX,
          width: requireElement(root, ".wc-contacts").getBoundingClientRect()
            .width,
        };
        splitter.setPointerCapture(event.pointerId);
        document.body.classList.add("resizing");
      },
      { signal },
    );
    splitter.addEventListener(
      "pointermove",
      (event) => {
        if (!dragging) return;
        const available = availableContactsWidth();
        const width = Math.min(
          420,
          Math.max(
            220,
            Math.min(available, dragging.width + event.clientX - dragging.x),
          ),
        );
        preferences = { ...preferences, contactsWidth: Math.round(width) };
        applyLayout();
        scheduleBounds();
      },
      { signal },
    );
    splitter.addEventListener("pointerup", finish, { signal });
    splitter.addEventListener("pointercancel", finish, { signal });
    splitter.addEventListener("lostpointercapture", finish, { signal });
    window.addEventListener("blur", finish, { signal });
    signal.addEventListener("abort", finish, { once: true });
    splitter.addEventListener(
      "keydown",
      (event) => {
        const values: Record<string, number> = {
          ArrowLeft: preferences.contactsWidth - 5,
          ArrowRight: preferences.contactsWidth + 5,
          Home: 220,
          End: 420,
        };
        if (values[event.key] === undefined) return;
        event.preventDefault();
        updatePreferences({ ...preferences, contactsWidth: values[event.key] });
        onSettingsChange();
      },
      { signal },
    );
  }

  applyLayout();
  root
    .querySelector(".wc-self")
    ?.addEventListener(
      "click",
      () => root.querySelector<HTMLButtonElement>("#open-settings")?.click(),
      { signal },
    );
  attachSplitter(root.querySelector<HTMLElement>("#contact-splitter"), signal);
  window.addEventListener(
    "resize",
    () => {
      applyLayout();
      scheduleBounds();
    },
    { signal },
  );
  shuffleContactNodes(root);
  return startBackgroundRefresh(() => {
    if (!document.body.classList.contains("resizing"))
      shuffleContactNodes(root);
  }, signal);
}
