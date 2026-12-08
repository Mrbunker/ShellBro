import {
  messageConfigurationPath,
  configurationDirectory,
  configurationAvatarFiles,
} from "../config-store.ts";
import type {
  ChatUser,
  ContactInput,
  Conversation,
  MessageInput,
} from "../types.ts";

const previewRule =
  "有消息时，群聊 preview 必须是「人名：消息」，使用全角冒号且不加空格：incoming 用最后一条消息的 senderId 查找 users 中的 name，outgoing 用「我」，冒号后填写最后一条消息的原文。其他会话直接使用最后一条消息的 text。空群聊可以省略 preview，已有摘要也须符合「人名：消息」格式。";

export function messageRules(themeId: string) {
  const feishu = themeId === "feishu";
  return `顶层包含 users 用户数组和 sessions 会话数组。users 集中保存用户 id、name、可选 avatar、avatarLocale；sessions 保存会话与各自的 messages，不重复声明成员资料。
个人会话通过 userId 引用 users；name 可省略，默认使用用户名称。群聊填写 isGroup: true 和群名，群头像配置在会话上。
sessions 的 id 唯一；pinned、active、isGroup 使用 true / false，非空列表只选一个 active 会话。pinned 默认 false；true ${feishu ? "会在上方头像区显示，但不改变完整会话列表的时间排序" : "保留置顶样式，但不改变会话列表的时间排序"}。${feishu ? "isBot 控制普通列表的机器人标签，与头像无关。" : ""}
每个 sessions 项填写 messages 数组。没有消息时填 []，面板显示单条收到的 [不支持的消息] 气泡，不写回配置。不要生成顶层 messages 或 contacts，也不使用群内 members 数组。
消息 direction 必填，incoming 为对方，outgoing 为自己；text 必填且非空。群聊 incoming 消息必须有 senderId，对应 users[].id，显示该用户姓名与头像；个人消息可省略 senderId，使用会话 userId。outgoing 使用自己的头像。
avatar 来源必须真实，不能填写空字符串或编造路径；无图片时省略，${feishu ? "自动生成姓名渐变文字头像" : "使用生成的文字头像"}。个人头像统一填写在 users 中。
minutesAgo 为非负分钟数；各会话消息按从旧到新排列，数值依次不增。会话 minutesAgo 与最后一条消息对应。
${previewRule}
聊天文字和摘要不绑定日期、星期、时段或日程；minutesAgo 只用于时间显示。`;
}

export function messageRulePrompt(
  themeId: string,
  defaultConversation?: Conversation,
) {
  const feishu = themeId === "feishu";
  const themeName = feishu ? "飞书" : themeId === "wechat" ? "微信" : "聊天";
  const avatars = [
    ...new Set([
      ...configurationAvatarFiles(),
      ...(defaultConversation
        ? [...defaultConversation.users, ...defaultConversation.sessions]
            .map((item) => item.avatar)
            .filter((avatar): avatar is string => typeof avatar === "string")
        : []),
    ]),
  ];
  const users: ChatUser[] = [
    {
      id: "user-lin",
      name: "林小川",
      ...(feishu ? { avatarLocale: "zh" as const } : {}),
    },
    { id: "user-z", name: "z" },
    { id: "user-de", name: "De" },
  ];
  const messages: MessageInput[] = [
    { direction: "incoming", text: "我记得这不是那谁吗？", minutesAgo: 14 },
    { direction: "outgoing", text: "谁啊", minutesAgo: 13 },
    { direction: "incoming", text: "就那个", minutesAgo: 12 },
    { direction: "outgoing", text: "哪个啊", minutesAgo: 11 },
    { direction: "outgoing", text: "你是不是记错了", minutesAgo: 10 },
    { direction: "incoming", text: "烦死了", minutesAgo: 9 },
    { direction: "incoming", text: "记不起来了", minutesAgo: 8 },
    { direction: "outgoing", text: "那先别想了", minutesAgo: 7 },
    { direction: "incoming", text: "刚才还在脑子里", minutesAgo: 6 },
    { direction: "outgoing", text: "现在呢", minutesAgo: 4 },
    { direction: "incoming", text: "现在没了", minutesAgo: 3 },
    { direction: "outgoing", text: "那算了", minutesAgo: 2 },
  ];
  const sessions: ContactInput[] = [
    {
      id: "chat-1",
      userId: "user-lin",
      name: "林小川",
      preview: "那算了",
      pinned: true,
      active: true,
      minutesAgo: 2,
      messages,
      ...(feishu ? { isBot: false } : {}),
    },
  ];
  if (feishu)
    sessions.push({
      id: "bot-1",
      name: "小圆助手",
      icon: "robot-avatar",
      isBot: true,
      pinned: false,
      active: false,
      preview: "[图片]",
      minutesAgo: 10,
      messages: [{ direction: "incoming", text: "[图片]", minutesAgo: 10 }],
    });
  sessions.push({
    id: "group-1",
    name: "随便聊聊",
    isGroup: true,
    ...(feishu ? { icon: "group-avatar" } : {}),
    pinned: false,
    active: false,
    preview: "De：我也试试",
    minutesAgo: 2,
    messages: [
      {
        direction: "incoming",
        senderId: "user-z",
        text: "这个还挺好玩的",
        minutesAgo: 4,
      },
      {
        direction: "incoming",
        senderId: "user-de",
        text: "我也试试",
        minutesAgo: 2,
      },
    ],
  });
  return `为 ShellBro 的模拟生成一份“${themeName}消息” JSON 配置。

配置文件：${messageConfigurationPath(themeId)}
头像目录：${configurationDirectory()}/avatars/，相对 avatar 路径从此目录读取；plugin:avatars/ 路径从当前插件的随包头像读取。
可直接读取并修改此文件；保留未要求修改的内容，写入完整 JSON，应用重新获得焦点或重启后读取。用户只要求生成时，直接输出 JSON。

输出要求
- 只输出合法 JSON，顶层只包含 users 和 sessions 数组；不要代码围栏、注释或解释。
- 未指定数量时生成 6–10 个会话，active 会话生成 12–20 条消息，其他普通会话分别生成 2–6 条；特殊助手和用户要求的空会话保留空数组。
- 修改现有 JSON 时保留未要求改动的内容，返回完整配置。

users：统一用户资料
- id：必填唯一 string，使用字母、数字、下划线或短横线，最多 64 字符；同一人在不同会话中使用同一 id。
- name：必填非空 string，最多 100 字。
- avatar：可选非空 string，支持用户头像目录中的真实相对文件名、http/https 图片 URL、电脑绝对路径，以及已知的 plugin:avatars/ 插件头像。不要使用占位 URL、编造路径或文件名；没有真实来源时省略，不填空字符串或 null。
- avatarLocale：可选 zh / en / ja，控制文字头像取字。${feishu ? "中文取后两个汉字，英文取名字与姓氏首字母，日文取首字。" : "未配置图片时生成姓名文字头像。"}
${avatars.length ? `- 已知可用头像：${avatars.map((avatar) => JSON.stringify(avatar)).join("、")}。\n` : ""}
sessions：会话列表
- id：建议填写唯一 string，与用户 id 相互独立。
- userId：个人会话引用 users[].id，姓名和个人头像从用户资料读取；不为群聊填写 userId。
- name：群聊、特殊联系人必填；个人可省略，默认使用用户名称，也可填写会话显示名。
- isGroup：群聊 true；个人 false 或省略。群聊发送者直接引用顶层 users，不声明成员资料数组。
- avatar、icon：会话头像，可用于群聊和特殊联系人；个人头像放在 users。icon 优先于 avatar，二者选一个。${feishu ? "机器人用 robot-avatar，纪要助手用 minutes-avatar，安全助手用 shield-avatar，群聊用 group-avatar，个人文字头像省略 icon。" : "服务号用 service，公众号用 official，微信支付用 payment；群头像使用真实图片或省略。"}
- pinned、active：可选 boolean，默认 false；pinned=true ${feishu ? "会在上方头像区显示，但完整列表中的位置仍只由 minutesAgo 决定" : "保留置顶样式，但不改变列表位置"}。非空列表恰好一个 active=true，表示当前聊天。
${feishu ? "- isBot：boolean，true 在普通列表显示机器人标签；false 或省略时隐藏，置顶区不显示。" : ""}
- preview：简短会话摘要。${previewRule}
- 会话列表严格按 minutesAgo 从小到大排列，越新的会话越靠前；相同时间保持 JSON 中的先后顺序。
- messages：本会话的消息数组，不混入其他会话内容；空数组显示一条收到的“[不支持的消息]”气泡，仅用于显示。

sessions[].messages：各个会话自己的消息
- direction：必填 incoming（对方）或 outgoing（自己），自己使用设置里的个人头像，无需创建自己的会话。
- senderId：群聊 incoming 必填，引用 users[].id；至少安排两位成员发言，允许连续发言。个人消息可省略，默认使用会话 userId；outgoing 可省略 senderId。
- text：必填非空 string；图片、文件用“[图片]”“[文件]”表示，不生成附件对象。
- sessions 和 messages 都可填 minutesAgo：非负整数，表示距当前系统时间的分钟数。
- 每个会话的消息按旧到新排列，minutesAgo 依次不增；会话 minutesAgo 等于最后一条消息的 minutesAgo。
- 不生成顶层 messages、contacts 或群内 members。

内容要求
- 使用虚构人物和群名，对话自然、口语化、有松散上下文；允许同一方连续发言，避免机械轮换或无关句子拼接。
- text、preview 不与日期、星期、钟点、早晚、饭点、上下班、节日或行程强关联；“刚才”“现在”等弱相对词可以使用，不根据系统时间或 minutesAgo 编写对话。
- 用户指定的名字、原句和限制优先。

结构示例（仅示意字段与关联，请替换内容，不要照抄）：
${JSON.stringify({ users, sessions }, null, 2)}`;
}
