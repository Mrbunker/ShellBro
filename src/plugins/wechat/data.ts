import type { ThemeData } from "../../types.ts";
// 模拟聊天与群组，文案以用户指定的内容为准。
export default {
  contacts: [
    {
      name: "🌶️",
      pinned: true,
      preview: "[图片]",
      minutesAgo: 2900,
    },
    {
      name: "快乐老家",
      pinned: true,
      preview: "阿杰：哈哈哈哈",
      minutesAgo: 1500,
    },
    {
      name: "苏小波",
      preview: "现在没了",
      minutesAgo: 2,
      active: true,
    },
    {
      name: "陈一鸣（项目交付）",
      preview: "四分钟和零分钟没区别啊",
      minutesAgo: 43,
    },
    {
      name: "吃饭研究所",
      preview: "小陈：笑死",
      minutesAgo: 46,
    },
    {
      name: "文件传输助手",
      preview: "[图片]",
      minutesAgo: 61,
    },
    {
      name: "服务号",
      preview: "兴业银行：交易提醒",
      minutesAgo: 72,
    },
    {
      name: "公众号",
      preview: "央视新闻：决定了，今天下班回去蒸馒头",
      minutesAgo: 80,
    },
    {
      name: "微信支付",
      preview: "已续费 ¥25.00",
      minutesAgo: 254,
    },
  ],
  messages: [
    { direction: "incoming", text: "等一下", minutesAgo: 15 },
    { direction: "outgoing", text: "怎么了", minutesAgo: 14 },
    { direction: "incoming", text: "我记得这不是那谁吗？", minutesAgo: 13 },
    { direction: "outgoing", text: "谁啊", minutesAgo: 12 },
    { direction: "incoming", text: "就那个", minutesAgo: 11 },
    { direction: "outgoing", text: "哪个啊", minutesAgo: 10 },
    { direction: "outgoing", text: "你是不是记错了", minutesAgo: 9 },
    { direction: "incoming", text: "烦死了", minutesAgo: 8 },
    { direction: "incoming", text: "记不起来了", minutesAgo: 7 },
    { direction: "outgoing", text: "那先别想了", minutesAgo: 6 },
    { direction: "incoming", text: "刚才还在脑子里", minutesAgo: 5 },
    { direction: "outgoing", text: "现在呢", minutesAgo: 3 },
    { direction: "incoming", text: "现在没了", minutesAgo: 2 },
  ],
} satisfies ThemeData;
