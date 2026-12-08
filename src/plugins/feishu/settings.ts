import defaults from "./default-settings.ts";
import { themeColors } from "./theme-colors.ts";
import type { PluginSetting } from "../../types.ts";
export const feishuSettings: PluginSetting[] = [
  {
    key: "inputPlaceholder",
    type: "text",
    label: "输入框占位文本",
    default: defaults.inputPlaceholder,
  },
  {
    key: "conversationAlignment",
    type: "select",
    label: "会话显示模式",
    default: defaults.conversationAlignment,
    options: [
      { value: "left", label: "消息气泡左对齐" },
      { value: "right", label: "消息气泡左右分布" },
    ],
  },
  {
    key: "colorMode",
    type: "select",
    label: "颜色模式",
    default: defaults.colorMode,
    options: [
      { value: "system", label: "跟随系统" },
      { value: "light", label: "浅色" },
      { value: "dark", label: "深色" },
    ],
  },
  {
    key: "styleTheme",
    type: "select",
    label: "样式主题色",
    default: defaults.styleTheme,
    options: themeColors.map(({ value, label, light, dark }) => ({
      value,
      label,
      swatch: { light, dark },
    })),
  },
];
