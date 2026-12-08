import type { ThemeMountContext } from "../../types.ts";

export function mountFeishuComposer({
  root,
  context,
  signal,
}: ThemeMountContext) {
  const field = root.querySelector<HTMLTextAreaElement>("#address")!;
  const form = root.querySelector<HTMLFormElement>("#address-form")!;
  const hint = root.querySelector<HTMLElement>(".fs-composer-hint")!;
  const mode =
    context.settings.sendMode === "mod-enter" ? "mod-enter" : "enter";
  hint.textContent = mode === "enter" ? "Shift + Enter 换行" : "Enter 换行";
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
      const send =
        mode === "enter"
          ? !event.metaKey && !event.ctrlKey
          : event.metaKey || event.ctrlKey;
      if (!send) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (field.value.trim()) form.requestSubmit();
    },
    { signal, capture: true },
  );
}
