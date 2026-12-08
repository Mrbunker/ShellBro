import type { ThemeData } from "../../types.ts";
export default {
  contacts: [
    {
      id: "assistant",
      isBot: true,
      name: "tlx的飞书助手",
      preview: "飞书助手：直接抄作业！拆解工作…",
      minutesAgo: 120,
    },
    {
      id: "minutes",
      isBot: true,
      name: "智能纪要助手",
      preview: "https://my.feishu.cn/docx/会议纪要",
      minutesAgo: 180,
    },
    {
      id: "wu",
      isBot: false,
      name: "吴奇新",
      preview: "通话结束：1小时0分13秒",
      minutesAgo: 240,
      active: true,
    },
    {
      id: "security",
      isBot: true,
      name: "账号安全中心",
      preview: "安全登录通知",
      minutesAgo: 300,
    },
    {
      id: "doubao",
      pinned: true,
      isBot: true,
      name: "豆包工作",
      preview: "今天有什么工作要处理？",
      minutesAgo: 360,
    },
    {
      id: "tang",
      isBot: false,
      name: "汤立鑫",
      preview: "[文件] ss分析报告_2026-06-09.md",
      minutesAgo: 420,
    },
    {
      id: "flow",
      isBot: true,
      name: "[flow]lexi-mind",
      preview: "webhook：Flow 流水线消息通知",
      minutesAgo: 480,
    },
    {
      id: "contacts",
      isBot: true,
      name: "联系人助手",
      preview: "联系人申请",
      minutesAgo: 540,
    },
  ],
  messages: [
    { direction: "outgoing", text: "我是tlx", minutesAgo: 245 },
    {
      direction: "incoming",
      text: "我接受了你的联系人申请，开始聊天吧！",
      minutesAgo: 244,
    },
  ],
} satisfies ThemeData;
