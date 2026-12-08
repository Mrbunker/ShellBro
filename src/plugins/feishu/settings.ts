import type { PluginSetting } from "../../types.ts";
export const feishuSettings: PluginSetting[] = [
  {
    key: "inputPlaceholder",
    type: "text",
    label: "输入框占位文本",
    default: "",
  },
  {
    key: "conversationAlignment",
    type: "select",
    label: "会话显示模式",
    default: "left",
    options: [
      { value: "left", label: "消息气泡左对齐" },
      { value: "right", label: "消息气泡左右分布" },
    ],
  },
  {
    key: "sendMode",
    type: "select",
    label: "发送快捷键",
    default: "enter",
    options: [
      { value: "enter", label: "Enter 发送，Shift + Enter 换行" },
      { value: "mod-enter", label: "Ctrl / ⌘ + Enter 发送，Enter 换行" },
    ],
  },
  {
    key: "colorMode",
    type: "select",
    label: "颜色模式",
    default: "system",
    options: [
      { value: "system", label: "跟随系统" },
      { value: "light", label: "浅色" },
      { value: "dark", label: "深色" },
    ],
  },
  {
    key: "accentColor",
    type: "text",
    label: "主题主色",
    default: "",
    description: "填写十六进制颜色，例如 #3370ff。留空恢复默认。",
  },
  {
    key: "colors",
    type: "json",
    label: "分区颜色",
    default: { light: {}, dark: {} },
    description:
      "分别设置 light / dark 中的 sidebar（侧边栏）、groups（分组栏）、panel（会话与聊天）、background（窗口底色）、selected（选中背景）、hover（应用栏悬停）、circleButton（搜索/创建圆底）、circleIcon（搜索/创建图标）、groupHover（分组栏悬停）、contactHover（会话悬停）、pressed（按压）、tooltip（提示背景）、outgoing / incoming（消息气泡）、text、muted、border、accent。颜色使用 #RRGGBB；留空使用默认。",
  },
];
