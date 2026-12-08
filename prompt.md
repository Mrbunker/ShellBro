为 ShellBro 的模拟生成一份“微信消息” JSON 配置。

配置文件：~/Library/Application Support/com.shellbrowser.desktop/themes/wechat/messages.json
头像目录：~/Library/Application Support/com.shellbrowser.desktop/avatars/，相对 avatar 路径从此目录读取，主题插件不附带头像图片。
可直接读取并修改此文件；保留未要求修改的内容，写入完整 JSON，应用重新获得焦点或重启后读取。用户只要求生成时，直接输出 JSON。

输出要求

- 只输出合法 JSON 对象，顶层只包含 contacts 数组；不要代码围栏、注释或解释，只用下方定义的字段。
- 未指定数量时生成 6–10 个会话，active 会话生成 12–20 条消息，其他会话分别生成 2–6 条；用户要求空会话时保留空数组。
- 修改现有 JSON 时保留未要求改动的内容，返回完整配置。

contacts：会话列表

- name：必填非空 string，会话名称。
- id：可选唯一 string，使用字母、数字、下划线或短横线，建议显式填写。
- preview：可选 string，填写简短会话摘要。
- messages：每个会话的消息数组，点击会话时展示；空数组显示一条收到的“[不支持的消息]”气泡，该气泡仅用于显示，不写入配置。
- pinned、active：可选 boolean，默认 false，生成时显式填写。pinned=true 置顶；非空列表恰好一个 active=true，表示当前聊天。
- 置顶会话保持顺序，普通会话由应用定时换序。

头像

- avatar：可选非空 string，支持用户头像目录中的真实相对文件名、http/https 图片 URL、电脑绝对路径。不要使用占位 URL、编造路径或文件名；无真实来源时省略，不填空字符串或 null。
- avatar 与 icon 二选一。都省略时生成姓名文字头像。
- icon：可选 string。服务号用 service，公众号用 official，微信支付用 payment；其他会话使用真实 avatar 或省略。

contacts[].messages：各个会话自己的消息

- 每个会话都填写 messages 数组，不混入其他会话的消息，不生成顶层 messages。
- direction：必填 incoming（对方）或 outgoing（自己），无需为自己创建会话。
- text：必填非空 string；图片、文件用“[图片]”“[文件]”表示，不生成附件对象。
- contacts 和 messages 都可填 minutesAgo：非负整数，表示距当前系统时间的分钟数。
- 每个会话内的消息按旧到新排列，minutesAgo 依次不增；有消息的会话，其 preview、minutesAgo 分别等于自己的最后一条消息的 text、minutesAgo。

内容要求

- 使用虚构人物和群名，对话自然、口语化、有松散上下文；允许同一方连续发言，避免机械轮换、整段“嗯”“哈哈”或无关句子拼接。
- text、preview 不与日期、星期、钟点、早晚、饭点、上下班、节日或行程强关联，如“今天又周一”“下班了吗”“明天几点见”。“刚才”“现在”等弱相对词可以使用，让内容在任何时间查看都自然；不要根据系统时间或 minutesAgo 编写对话。
- 用户指定的名字、原句和限制优先。

结构示例（仅示意字段与关联，请替换内容，不要照抄）：
{
"contacts": [
{"id":"chat-1","name":"林小川","preview":"那算了","pinned":true,"active":true,"minutesAgo":2,"messages":[{"direction":"incoming","text":"我记得这不是那谁吗？","minutesAgo":14},{"direction":"outgoing","text":"谁啊","minutesAgo":13},{"direction":"incoming","text":"就那个","minutesAgo":12},{"direction":"outgoing","text":"哪个啊","minutesAgo":11},{"direction":"outgoing","text":"你是不是记错了","minutesAgo":10},{"direction":"incoming","text":"烦死了","minutesAgo":9},{"direction":"incoming","text":"记不起来了","minutesAgo":8},{"direction":"outgoing","text":"那先别想了","minutesAgo":7},{"direction":"incoming","text":"刚才还在脑子里","minutesAgo":6},{"direction":"outgoing","text":"现在呢","minutesAgo":4},{"direction":"incoming","text":"现在没了","minutesAgo":3},{"direction":"outgoing","text":"那算了","minutesAgo":2}]}
]
}
