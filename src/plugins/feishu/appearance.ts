import { getThemeColor } from "./theme-colors.ts";
export const palettes = {
  light: {
    accent: "#3370ff",
    background: "#ececee",
    sidebar: "#ececee",
    groups: "#f4f5f7",
    panel: "#ffffff",
    text: "#252930",
    muted: "#9096a2",
    border: "#dee0e3",
    selected: "#e4edff",
    hover: "#f6f6f7",
    circleButton: "#fafafb",
    circleIcon: "#4d5157",
    groupHover: "#e9eaec",
    contactHover: "#f0f0f0",
    pressed: "#e1e2e5",
    tooltip: "#202124",
    outgoing: "#d2e3ff",
    incoming: "#eff0f1",
  },
  dark: {
    accent: "#4c88ff",
    background: "#090909",
    sidebar: "#090909",
    groups: "#101010",
    panel: "#141414",
    text: "#dfe0e2",
    muted: "#85878b",
    border: "#303030",
    selected: "#202d47",
    hover: "#252525",
    circleButton: "#232323",
    circleIcon: "#afb1b6",
    groupHover: "#242424",
    contactHover: "#252525",
    pressed: "#303030",
    tooltip: "#33363b",
    outgoing: "#163566",
    incoming: "#262626",
  },
};
export type ColorName = keyof typeof palettes.light;
export function colorMode(settings: Record<string, unknown>) {
  return settings.colorMode === "light" || settings.colorMode === "dark"
    ? settings.colorMode
    : "system";
}
export function appearance(settings: Record<string, unknown>) {
  const mode = colorMode(settings);
  const theme = getThemeColor(settings.styleTheme);
  const light = {
    ...palettes.light,
    sidebar: theme.lightBase,
    background: theme.lightBase,
    groups: theme.lightGroups,
    circleButton: theme.strong ? "rgba(255,255,255,0.15)" : "#fafafb",
    circleIcon: theme.strong ? "#ffffff" : "#4d5157",
    hover: theme.strong ? "rgba(255,255,255,0.12)" : palettes.light.hover,
    pressed: theme.strong ? "rgba(255,255,255,0.2)" : palettes.light.pressed,
  };
  const dark = {
    ...palettes.dark,
    sidebar: theme.darkBase,
    background: theme.darkBase,
    groups: theme.darkGroups,
    circleButton: "rgba(255,255,255,0.08)",
    circleIcon: "#afb1b6",
    hover: "rgba(255,255,255,0.08)",
    pressed: "rgba(255,255,255,0.12)",
  };
  const variables = Object.keys(palettes.light).map((key) => {
    const name = key as ColorName;
    return `--fs-${name}:light-dark(${light[name]}, ${dark[name]})`;
  });
  variables.push(
    `--fs-sidebar-background-light:${theme.lightSidebar}`,
    `--fs-sidebar-background-dark:${theme.darkSidebar}`,
    `--fs-navText:light-dark(${theme.strong ? "#ffffff" : "#6b7078"}, #c7c9ce)`,
    `--fs-navIcon:light-dark(${theme.strong ? "rgba(255,255,255,0.8)" : "#909295"}, #b1b4bb)`,
    `--fs-navSelectedBackground:light-dark(#ffffff, #2d2d2d)`,
    `--fs-navSelectedText:light-dark(${palettes.light.text}, ${palettes.dark.text})`,
    `--fs-navSelectedIcon:light-dark(${palettes.light.accent}, ${palettes.dark.accent})`,
  );
  return `color-scheme:${mode === "system" ? "inherit" : mode};${variables.join(";")}`;
}
