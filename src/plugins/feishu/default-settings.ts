// 用户当前飞书设置的默认示例；已有本地设置优先。
export default {
  inputPlaceholder: "沟通时请保持“公开可接受”",
  conversationAlignment: "right",
  colorMode: "system",
  styleTheme: "horizon",
  layout: {
    sidebar: {
      width: 120,
      collapsed: true,
    },
    groups: {
      width: 140,
      collapsed: false,
    },
    contacts: {
      width: 288,
      collapsed: false,
    },
    layoutVersion: 2,
  },
} as const;
