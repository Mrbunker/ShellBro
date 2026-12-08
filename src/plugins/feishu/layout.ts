import { configurationStorage } from "../../config-store.ts";
import type { ThemeContext } from "../../types.ts";
import { feishuIcon } from "./icons.ts";
export const panelDefinitions = {
  sidebar: { min: 120, max: 320, width: 160, compact: 68, label: "侧边栏" },
  groups: { min: 140, max: 280, width: 144, compact: 48, label: "消息分组栏" },
  contacts: {
    min: 288,
    max: 480,
    width: 288,
    compact: 288,
    label: "消息会话栏",
  },
};
type Panel = keyof typeof panelDefinitions;
type Layout = Record<Panel, { width: number; collapsed: boolean }>;
export function normalizeLayout(value: unknown): Layout {
  const saved =
    value && typeof value === "object" ? (value as Partial<Layout>) : {};
  return Object.fromEntries(
    Object.entries(panelDefinitions).map(([name, definition]) => {
      const panel = saved[name as Panel];
      const width = Number(panel?.width);
      return [
        name,
        {
          width: Number.isFinite(width)
            ? Math.round(
                Math.max(definition.min, Math.min(definition.max, width)),
              )
            : definition.width,
          collapsed: name !== "contacts" && panel?.collapsed === true,
        },
      ];
    }),
  ) as Layout;
}
// Earlier releases saved these oversized bootstrap widths alongside collapsed states.
export function migrateLayout(value: unknown): Layout {
  const layout = normalizeLayout(value);
  if (
    !value ||
    typeof value !== "object" ||
    ("layoutVersion" in value && value.layoutVersion === 2)
  )
    return layout;
  const previousDefaults = {
    sidebar: [156, 212],
    groups: [180, 190],
    contacts: [320, 340],
  };
  for (const name of Object.keys(panelDefinitions) as Panel[]) {
    if (previousDefaults[name].includes(layout[name].width))
      layout[name].width = panelDefinitions[name].width;
  }
  return layout;
}

export function fitLayout(layout: Layout, available: number) {
  const panels = Object.keys(panelDefinitions) as Panel[];
  const widths = Object.fromEntries(
    panels.map((name) => [
      name,
      name !== "contacts" && layout[name].collapsed
        ? panelDefinitions[name].compact
        : Math.max(panelDefinitions[name].min, layout[name].width),
    ]),
  ) as Record<Panel, number>;
  let excess =
    panels.reduce((sum, name) => sum + widths[name], 0) -
    Math.max(
      panels.reduce((sum, name) => sum + panelDefinitions[name].compact, 0),
      available - 306,
    );
  for (const name of ["contacts", "groups", "sidebar"] as Panel[]) {
    const reduction = Math.min(
      Math.max(0, excess),
      widths[name] - panelDefinitions[name].compact,
    );
    widths[name] -= reduction;
    excess -= reduction;
  }
  return widths;
}
export function mountFeishuShell({
  root,
  context,
  signal,
  scheduleBounds,
}: {
  root: HTMLElement;
  context: ThemeContext;
  signal: AbortSignal;
  scheduleBounds: () => void;
}) {
  const shell = root.querySelector<HTMLElement>(".feishu-shell")!;
  const key = `shell-browser.plugin.${context.themeId}.layout`;
  let saved;
  try {
    saved = JSON.parse(configurationStorage.getItem(key) || "null");
  } catch {}
  const layout = migrateLayout(saved);
  if (!saved) {
    const dark =
      getComputedStyle(shell).colorScheme === "dark" ||
      (getComputedStyle(shell).colorScheme.includes("light dark") &&
        matchMedia("(prefers-color-scheme: dark)").matches);
    layout.sidebar.collapsed = true;
    layout.groups.collapsed = !dark;
  }
  const save = () =>
    configurationStorage.setItem(
      key,
      JSON.stringify({ ...layout, layoutVersion: 2 }),
    );
  if (saved) save();
  const apply = () => {
    const widths = fitLayout(layout, shell.clientWidth);
    for (const name of Object.keys(panelDefinitions) as Panel[]) {
      shell.style.setProperty(`--fs-${name}-width`, `${widths[name]}px`);
      const compact =
        name !== "contacts" &&
        (layout[name].collapsed || widths[name] < panelDefinitions[name].min);
      if (name !== "contacts")
        shell.dataset[`${name}Compact`] = String(compact);
      const toggle = shell.querySelector(`[data-panel="${name}"]`);
      const action = compact ? "展开" : "收起";
      toggle?.setAttribute("aria-expanded", String(!compact));
      toggle?.setAttribute("title", `${action}${panelDefinitions[name].label}`);
      toggle?.setAttribute(
        "aria-label",
        `${action}${panelDefinitions[name].label}`,
      );
      const label = toggle?.querySelector(".fs-toggle-label");
      if (label) label.textContent = action;
      const icon = toggle?.querySelector(".fs-panel-toggle-icon");
      if (icon) icon.innerHTML = feishuIcon(context.sdk, "collapse");
      const splitter = shell.querySelector(`[data-resize="${name}"]`)!;
      splitter.setAttribute("aria-valuenow", String(widths[name]));
      splitter.setAttribute(
        "aria-valuetext",
        compact ? "已收起" : `${widths[name]} 像素`,
      );
    }
    scheduleBounds();
  };
  for (const name of Object.keys(panelDefinitions) as Panel[]) {
    const definition = panelDefinitions[name];
    shell.querySelector(`[data-panel="${name}"]`)?.addEventListener(
      "click",
      () => {
        layout[name].collapsed = shell.dataset[`${name}Compact`] !== "true";
        save();
        apply();
      },
      { signal },
    );
    const splitter = shell.querySelector<HTMLElement>(
      `[data-resize="${name}"]`,
    )!;
    let drag: { x: number; width: number } | undefined;
    const finish = () => {
      if (!drag) return;
      drag = undefined;
      if (shell.dataset.resizingPanel === name)
        delete shell.dataset.resizingPanel;
      document.body.classList.remove("resizing");
      save();
    };
    splitter.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        drag = {
          x: event.clientX,
          width: shell.querySelector(`.fs-${name}`)!.getBoundingClientRect()
            .width,
        };
        splitter.setPointerCapture(event.pointerId);
        shell.dataset.resizingPanel = name;
        document.body.classList.add("resizing");
      },
      { signal },
    );
    splitter.addEventListener(
      "pointermove",
      (event) => {
        if (!drag) return;
        const width = drag.width + event.clientX - drag.x;
        layout[name].collapsed =
          name !== "contacts" && width < definition.min - 28;
        if (!layout[name].collapsed)
          layout[name].width = Math.round(
            Math.max(definition.min, Math.min(definition.max, width)),
          );
        apply();
      },
      { signal },
    );
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
      splitter.addEventListener(event, finish, { signal });
    window.addEventListener("blur", finish, { signal });
    signal.addEventListener("abort", finish, { once: true });
    splitter.addEventListener(
      "keydown",
      (event) => {
        if (
          (event.key === "Enter" || event.key === " ") &&
          name !== "contacts"
        ) {
          event.preventDefault();
          layout[name].collapsed = !layout[name].collapsed;
        } else if (
          ["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
        ) {
          event.preventDefault();
          layout[name].collapsed = false;
          layout[name].width =
            event.key === "Home"
              ? definition.min
              : event.key === "End"
                ? definition.max
                : Math.max(
                    definition.min,
                    Math.min(
                      definition.max,
                      layout[name].width + (event.key === "ArrowLeft" ? -8 : 8),
                    ),
                  );
        } else return;
        save();
        apply();
      },
      { signal },
    );
  }
  window.addEventListener("resize", apply, { signal });
  const observer = new ResizeObserver(apply);
  observer.observe(shell);
  apply();
  return () => observer.disconnect();
}
