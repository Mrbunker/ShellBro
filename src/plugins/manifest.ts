import type {
  PluginManifest,
  PluginSetting,
  ThemeImplementation,
} from "../types.ts";
export function validateManifest(input: unknown): PluginManifest & {
  settings: PluginSetting[];
  features: ("avatar" | "messages")[];
  styles: string[];
} {
  const value = input as Partial<PluginManifest> | null;
  if (
    !value ||
    value.apiVersion !== 1 ||
    !/^[a-z][a-z0-9-]{0,63}$/.test(value.id || "") ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.version !== "string" ||
    !value.version.trim()
  ) {
    throw new Error("插件 ID、名称、版本或 API 版本不正确");
  }
  const files = [value.entry, ...(value.styles || [])];
  if (
    !/\.m?js$/.test(value.entry || "") ||
    files.some(
      (file) =>
        typeof file !== "string" ||
        file.startsWith("/") ||
        file.includes("\\") ||
        file.split("/").some((part) => !part || part === "." || part === ".."),
    )
  ) {
    throw new Error("插件文件必须使用仓库内的相对路径，entry 必须是 JS module");
  }
  if (
    !Array.isArray(value.features || []) ||
    (value.features || []).some(
      (feature) => !["avatar", "messages"].includes(feature),
    )
  )
    throw new Error("插件包含不支持的 features");
  const fields = value.settings || [];
  if (!Array.isArray(fields)) throw new Error("插件 settings 必须是数组");
  const keys = new Set();
  for (const field of fields) {
    if (
      !/^[a-z][a-zA-Z0-9_-]*$/.test(field.key || "") ||
      keys.has(field.key) ||
      !["text", "json", "select", "switch"].includes(field.type) ||
      !field.label
    ) {
      throw new Error("插件 settings 字段不正确或重复");
    }
    if (
      field.type === "select" &&
      (!Array.isArray(field.options) ||
        field.options.some(
          (option) =>
            typeof option.value !== "string" ||
            typeof option.label !== "string" ||
            (option.swatch !== undefined &&
              (typeof option.swatch?.light !== "string" ||
                typeof option.swatch?.dark !== "string")),
        ))
    ) {
      throw new Error("插件 select 设置必须提供 options");
    }
    if (
      field.type === "switch" &&
      field.default !== undefined &&
      typeof field.default !== "boolean"
    ) {
      throw new Error("插件 switch 设置的默认值必须是布尔值");
    }
    keys.add(field.key);
  }
  return {
    ...value,
    apiVersion: 1,
    id: value.id!,
    name: value.name,
    version: value.version,
    entry: value.entry!,
    styles: value.styles || [],
    settings: fields.filter((field) => field.key !== "hideCurrentUrl"),
    features: value.features || [],
  };
}

export function validateTheme(value: unknown): ThemeImplementation {
  const theme = value as ThemeImplementation | undefined;
  if (
    typeof theme?.renderShell !== "function" ||
    typeof theme?.renderStart !== "function"
  ) {
    throw new Error("插件必须导出 renderShell 和 renderStart");
  }
  for (const hook of [
    "mountShell",
    "mountStart",
    "onMessagesChanged",
  ] as const) {
    if (theme[hook] !== undefined && typeof theme[hook] !== "function")
      throw new Error(`插件 ${hook} 必须是函数`);
  }
  return theme;
}

export function validateShell(html: unknown) {
  if (typeof html !== "string")
    throw new Error("renderShell 必须返回 HTML 字符串");
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const selector of [
    "[data-browser-slot]",
    "#address-form",
    '[data-ui="address"]',
  ]) {
    if (!template.content.querySelector(selector))
      throw new Error(`主题缺少必要元素：${selector}`);
  }
  return html;
}
