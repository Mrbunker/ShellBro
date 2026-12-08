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
export function appearance(settings: Record<string, unknown>) {
  const mode =
    settings.colorMode === "light" || settings.colorMode === "dark"
      ? settings.colorMode
      : "system";
  const colors =
    settings.colors && typeof settings.colors === "object"
      ? (settings.colors as Record<string, Record<string, unknown>>)
      : {};
  const valid = (value: unknown): value is string =>
    typeof value === "string" &&
    /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i.test(value);
  const variables = Object.keys(palettes.light)
    .map((key) => {
      const name = key as ColorName;
      const light = valid(colors.light?.[name])
        ? colors.light[name]
        : palettes.light[name];
      const dark = valid(colors.dark?.[name])
        ? colors.dark[name]
        : palettes.dark[name];
      const value =
        name === "accent" && valid(settings.accentColor)
          ? settings.accentColor
          : `light-dark(${light}, ${dark})`;
      return `--fs-${name}:${value}`;
    })
    .join(";");
  return `color-scheme:${mode === "system" ? "inherit" : mode};${variables}`;
}
