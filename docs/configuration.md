# 配置文件

桌面应用使用 Tauri 的 `app_data_dir`。macOS 路径为：

```text
~/Library/Application Support/com.shellbrowser.desktop/
├── config.json
├── themes/
│   ├── minimal/settings.json
│   ├── wechat/
│   │   ├── settings.json
│   │   ├── messages.json
│   │   └── messages.draft.txt
│   └── feishu/
│       ├── settings.json
│       ├── messages.json
│       └── messages.draft.txt
├── avatars/self.jpg
├── theme-plugins/
└── state/
    ├── browser-session.json
    ├── window-size.json
    ├── settings-window.json
    ├── local-storage-migrated.json
    └── legacy-backup/
```

文件按需创建。安装的仓库主题使用自身主题 ID 的目录。

`config.json` 保存 `theme`、`appearance`、`hideCurrentUrl`、`userAgentMode`、`customUserAgent`、`openMode` 等通用设置。

`themes/<主题 ID>/settings.json` 直接保存主题设置字段，`layout` 保存该主题的布局。

`themes/<主题 ID>/messages.json` 保存顶层 `users` 用户资料和 `sessions` 会话列表。用户姓名、头像集中在 `users`；个人会话通过 `userId` 引用用户，群聊设置 `isGroup: true`，消息通过 `senderId` 引用发言用户。群名、群头像、置顶、选中状态与聊天内容属于会话。

每个 `sessions[].messages` 保存自己的消息，`active` 表示当前选中会话。微信和飞书的群聊显示各位发送者的姓名、头像和气泡，自己发出的消息使用设置中的个人头像。空消息数组显示一条收到的“[不支持的消息]”，不写回文件。

```json
{
  "users": [
    { "id": "user-z", "name": "z" },
    { "id": "user-de", "name": "De" }
  ],
  "sessions": [
    { "id": "chat-z", "userId": "user-z", "messages": [] },
    {
      "id": "group-1",
      "name": "随便聊聊",
      "isGroup": true,
      "active": true,
      "messages": [
        {
          "direction": "incoming",
          "senderId": "user-z",
          "text": "这个挺有意思",
          "minutesAgo": 3
        },
        {
          "direction": "incoming",
          "senderId": "user-de",
          "text": "我也试试",
          "minutesAgo": 2
        },
        { "direction": "outgoing", "text": "一起试试", "minutesAgo": 1 }
      ]
    }
  ]
}
```

`users[].avatar` 支持真实图片文件名、网络 URL 或绝对路径；`avatarLocale` 控制文字头像取字。没有图片时生成文字头像，未找到的发送者显示用户 ID。群头像和特殊联系人图标继续配置在 `sessions` 上。个人会话的 `name` 可以省略，默认使用对应用户名称，也可作为会话显示名覆盖。

旧 `contacts` 会自动迁移为 `sessions`，群内 `members` 提升到顶层 `users`，个人会话头像转入对应用户资料。旧顶层 `messages` 仅迁入原 active 会话，不覆盖已有会话消息，也不复制到其他会话。迁移后的配置不再保存 `contacts`、`members` 或顶层 `messages`。旧纯消息数组仍可读取。消息编辑器保存后清除草稿文件；无效输入保留在 `messages.draft.txt`，不会覆盖生效配置。

`state/browser-session.json` 保存浏览会话、历史记录、收藏夹、网站规则等原生浏览器数据。网站 Cookie 和登录数据仍由 WebKit/WebView 管理。

## 手动编辑与 AI 编辑

消息 JSON 的「复制规则 Prompt」包含当前电脑上的实际配置路径。可以直接修改对应的 `messages.json`，应用重新获得焦点或重启后读取。内容必须是完整、合法的配置；无效消息文件不会替换当前内存中的有效配置，并会报告错误。

通用和主题设置也会在应用重新获得焦点时读取。`state` 内的运行数据在应用启动时加载，不建议在应用运行期间修改。

## 迁移

首次运行新版本时导入原有 localStorage 设置和消息，以及旧的原生配置文件。已有新配置优先，不被旧数据覆盖。原始数据保存在 `state/legacy-backup`，迁移完成标记防止重复导入；旧 localStorage 也予以保留。

开发态与正式应用共享同一配置目录；浏览器中的前端预览继续使用 localStorage，不会修改桌面配置。

## 头像目录

所有头像文件由用户目录的 `avatars/` 管理。`avatar: "photo.jpg"` 与 `avatar: "avatars/photo.jpg"` 都指向这里；网络 URL 和绝对路径仍可用。主题插件不提供预设头像文件或默认头像路径；缺省头像由程序生成，用户上传的个人头像仍保存为独立图片。

迁移脚本 `scripts/migrate-avatars.ts <旧头像目录> <用户配置目录>` 会复制图片并校验内容，更新消息配置里的头像引用。已有同名图片内容不同时，导入文件使用带哈希的名称，不覆盖用户图片；配置原文保存在 `state/legacy-backup/avatar-migration`。迁移报告保存在 `state/avatars-migrated.json`。

## 消息结构与图片命名整理

新消息配置使用顶层 `users` 和 `sessions`；聊天内容位于各个 `sessions[].messages`，不再保存消息镜像。`scripts/organize-user-config.ts <用户配置目录>` 会把旧顶层消息迁入原 active 会话，优先保留已有的会话内消息，再移除旧字段。

群头像使用 `wx-group-1.jpg`、`wx-group-2.jpg` 等名称；人物头像使用 `wx-user-1.jpg`、`wx-user-2.jpg` 等名称。图片保留原扩展名，服务号、公众号、支付与文件传输助手保留用途名称。个人头像由设置管理，继续使用专用的 `self.jpg`。

飞书群头像使用 `fs-group-1.svg` 至 `fs-group-4.svg`，分别为青蓝、蓝、紫、绿色圆底和白色群成员图标。群会话填写 `isGroup: true` 和对应的 `avatar` 文件名；旧 `group` / `group-avatar` 图标及未配置图片的群会话也使用这四种样式，按会话 ID 稳定分配颜色。成员消息继续使用成员自己的头像。

整理时同步更新消息配置引用，原文件和配置保存在 `state/legacy-backup/config-cleanup`。`state/avatar-renames.json` 记录名称映射，兼容旧头像名称。

`scripts/refresh-user-avatars.ts <用户配置目录>` 创建四种飞书群头像、更新旧群头像引用，并将无引用的旧头像、`state/legacy-backup` 和头像迁移报告移到 macOS 废纸篓的 `ShellBro-config-cleanup-*` 目录。有效配置、个人头像、四种群头像、运行状态和防止重复导入的 `state/local-storage-migrated.json` 保留；`avatar-renames.json` 保留仍有效的名称映射。
