import type { ThemeMountContext } from "../../types.ts";

export function mountFeishuComposer({ root, signal }: ThemeMountContext) {
  const field = root.querySelector<HTMLTextAreaElement>("#address")!;
  const form = root.querySelector<HTMLFormElement>("#address-form")!;
  const composer = root.querySelector<HTMLElement>(".fs-composer")!;
  let layoutFrame = 0;

  function syncLayout() {
    // Always measure with the buttons beside the field. This keeps a long value
    // expanded even when the extra full-width line would otherwise make it fit.
    composer.removeAttribute("data-expanded");
    const previousHeight = field.style.height;
    const previousFieldSizing = field.style.getPropertyValue("field-sizing");
    field.style.setProperty("field-sizing", "fixed");
    field.style.height = "0px";
    const style = getComputedStyle(field);
    const singleLineHeight =
      Number.parseFloat(style.lineHeight) +
      Number.parseFloat(style.paddingTop) +
      Number.parseFloat(style.paddingBottom);
    const expanded =
      field.value.includes("\n") || field.scrollHeight > singleLineHeight + 1;
    if (previousFieldSizing)
      field.style.setProperty("field-sizing", previousFieldSizing);
    else field.style.removeProperty("field-sizing");
    if (previousHeight) field.style.height = previousHeight;
    else field.style.removeProperty("height");
    composer.toggleAttribute("data-expanded", expanded);
  }

  function scheduleLayout() {
    cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(syncLayout);
  }

  field.addEventListener("input", scheduleLayout, { signal });
  const resizeObserver = new ResizeObserver(scheduleLayout);
  resizeObserver.observe(composer);
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(layoutFrame);
      resizeObserver.disconnect();
    },
    { once: true },
  );
  scheduleLayout();

  field.addEventListener(
    "keydown",
    (event) => {
      if (
        event.key !== "Enter" ||
        event.isComposing ||
        event.shiftKey ||
        event.altKey
      )
        return;
      if (event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (field.value.trim()) form.requestSubmit();
    },
    { signal, capture: true },
  );
}
