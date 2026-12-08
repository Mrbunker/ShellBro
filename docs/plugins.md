# 主题插件 API v1

仓库根目录必须包含 `plugin.json`，并提交可直接加载的 ES module。插件通过宿主传入的 `sdk` 使用公共控件和数据，不需要引用应用源码。

```json
{
  "apiVersion": 1,
  "id": "paper",
  "name": "纸白",
  "version": "1.0.0",
  "entry": "theme.mjs",
  "styles": ["theme.css"],
  "features": [],
  "settings": []
}
```

ID 使用小写字母、数字和连字符，以字母开头，最长 64 字符。`minimal`、`wechat` 和 `feishu` 为内置主题保留。文件路径必须相对仓库根目录，不能包含上级目录或符号链接。

## 渲染与生命周期

```js
export default {
  renderShell({ sdk, settings, avatar, messages, contacts, themes }) {
    return `<main class="paper-theme">
      <header>${sdk.addressForm()}${sdk.settingsButton()}</header>
      <div data-browser-slot></div>
    </main>`;
  },
  renderStart(context) {
    return "";
  },
  mountShell({ root, context, signal, scheduleBounds }) {
    // 给事件监听传入 signal；布局改变后调用 scheduleBounds()。
    return () => {
      /* 清理主题自己创建的资源 */
    };
  },
  mountStart({ root, context }) {
    return () => {
      /* 默认内容重新渲染或页面退出时清理 */
    };
  },
  onMessagesChanged({ root, context }) {
    // 可在这里同步会话列表的消息摘要。
  },
};
```

`renderShell`、`renderStart` 必填，返回 HTML 字符串，其余钩子可省略。`mountShell` 返回清理函数，切换主题时调用；事件可直接使用宿主的 AbortSignal。拖拽布局保持网页显示，主题只需请求更新边界。

外壳必须提供以下元素：

| 元素                  | 用途                        |
| --------------------- | --------------------------- |
| `[data-browser-slot]` | 有实际尺寸的 WebView 内容区 |
| `form#address-form`   | 网址提交表单                |
| `[data-ui="address"]` | 宿主挂载 UI SDK Input       |

`sdk.addressForm()` 生成表单和输入框挂载点。导航错误由宿主显示在网页区域，插件无需提供错误提示节点。
`sdk.settingsButton({ className, icon })` 生成设置按钮挂载点，默认使用齿轮图标。宿主挂载 UI SDK Button。

`sdk.bookmarksButton({ className, icon })` 生成收藏夹入口，默认表情图标；`sdk.browserMenuButton({ className, icon })` 生成浏览器菜单入口，默认省略号图标。宿主挂载 UI SDK Button 并处理操作；这两个入口可选，所有主题都支持系统菜单和快捷键。需要使用自己的图标时，可手写带 `data-ui="bookmarks-button"` 或 `data-ui="browser-menu"` 的挂载点，内部放置图标 HTML，`data-class` 指定按钮样式。

收藏夹在入口按钮旁弹出，不占用网页区域。桌面应用使用原生弹出菜单，网页预览使用 UI SDK Popover。宿主在 `[data-browser-slot]` 内挂载查找栏，并用 `[data-native-content]` 同步原生网页边界。插件只需让内容区具有实际尺寸，内部不要放置其他元素。

CSS 使用主题自己的 class，以免影响其他主题。仓库 CSS 只在该主题激活时启用。ES module 可以相对导入仓库内的其他 JS；TypeScript、npm 依赖和 JSX 应在发布前打包，浏览器不能直接解析裸包名或源码 TS / JSX。

本仓库的插件示例源码为 `examples/theme-plugin/theme.ts`，使用 `ThemeImplementation` 检查生命周期契约。运行 `npm run plugin:example -- <新输出目录>` 可生成包含 `theme.mjs`、CSS 和清单的独立插件目录，再提交这个目录到插件仓库。内置主题使用 `npm run plugin:export -- minimal|wechat|feishu <新输出目录>` 导出。

## SDK 与数据

| 字段                                            | 用途                         |
| ----------------------------------------------- | ---------------------------- |
| `sdk.escapeHtml(value)`                         | 转义放入 HTML 的文字         |
| `sdk.icon(name)`                                | 宿主提供的 SVG 图标          |
| `sdk.asset('ui-icons/voice.png')`               | 当前插件资源 URL             |
| `sdk.minutesAgo(minutes)`                       | 相对本次会话系统时间的时间戳 |
| `sdk.timeMarkup(timestamp, className, compact)` | 可自动刷新的时间节点         |
| `sdk.refreshTimes(root)`                        | 刷新时间显示                 |
| `settings`                                      | 当前插件声明的设置值         |
| `avatar`                                        | 用户头像 URL                 |
| `messages`                                      | 当前插件的聊天消息数组       |

需要头像设置时在清单中声明 `"features": ["avatar"]`，头像由用户配置提供，主题不附带预设头像文件。输出自己的头像节点时使用 `data-self-avatar`，宿主会同步修改。

需要消息 JSON 设置时声明 `"features": ["messages"]`，并在 JS 默认导出中提供 `defaultMessages` 和 `defaultContacts` 数组。每条消息使用 `{ "direction": "incoming", "text": "啊？", "minutesAgo": 3 }`；`outgoing` 为自己，`minutesAgo` 可省略。消息按旧到新排列。

设置、消息与编辑草稿均按插件 ID 保存。内置微信主题沿用原存储键，已有头像和消息继续生效。

## 专属设置

`settings` 声明会在该插件的设置分类下生成 UI SDK 控件，支持 `text`、`json`、`select`、`switch`。字段 key 不能重复。

```json
{
  "settings": [
    { "key": "title", "type": "text", "label": "标题", "default": "纸白" },
    { "key": "items", "type": "json", "label": "内容", "default": [] },
    {
      "key": "background",
      "type": "select",
      "label": "背景颜色",
      "default": "#fff",
      "options": [
        { "value": "#fff", "label": "白色" },
        { "value": "#faf7f2", "label": "暖白" }
      ]
    }
  ]
}
```

`switch` 使用 UI SDK Switch，默认值为布尔值。地址栏的“输入框不展示当前 URL”由宿主的通用设置统一控制，所有内置及仓库主题共用；插件无需声明此项。

正确的输入自动保存并更新主题。JSON 错误显示在字段下，保留已生效值。卸载主题保留其设置，重新安装相同 ID 后恢复。

消息 JSON 编辑器使用 `{ "users": [...], "sessions": [...] }`。用户字段为 `id`、`name`、可选 `avatar`、`avatarLocale`；会话字段包含 `id`、`userId`（个人会话）、`name`（群聊或特殊联系人名称）、`avatar` 或 `icon`（群聊或特殊联系人头像）、`preview`、`minutesAgo`，以及 `pinned`、`active`、`isGroup`、`isBot`。`active` 最多一个。旧 `contacts` 与群内 `members` 会自动迁移，个人头像与成员资料集中到 `users`。空会话或空消息数组仍可保存。

每个会话还可提供 `messages` 数组。宿主处理带 `data-contact-id="会话 id"` 的元素的点击及 Enter/空格操作，更新 `active`，从该会话派生当前消息，并通过 `onMessagesChanged` 刷新会话列表与标题，切换到消息面板。`context.messages` 始终从当前会话的 `messages` 派生，不写入顶层 JSON；旧的顶层消息只迁移到原 active 会话。微信、飞书在数组为空时显示一条收到的“[不支持的消息]”，配置仍保留空数组。建议会话元素声明 `role="button"`、`tabindex="0"`、`aria-pressed`。

头像示例：`"avatar": "su-xiaobo.jpg"`、`"avatar": "https://example.com/avatar.jpg"`、`"avatar": "/Users/yourname/Pictures/avatar.png"`。相对文件名从用户配置目录的 `avatars/` 中读取，也可直接写 `avatars/su-xiaobo.jpg`；Windows 路径在 JSON 中需转义反斜杠，例如 `"avatar": "C:\\Users\\yourname\\Pictures\\avatar.png"`。本地绝对路径在桌面应用中通过 Tauri asset 协议加载，浏览器预览显示生成的文字头像。`icon` 字段优先于 `avatar`，使用自定义头像时移除 `icon`。

`sdk.avatar(source)` 将上述三种头像来源解析成可用于 `img.src` 的地址。会话列表与聊天消息均应使用此接口；相对头像从用户配置目录的 `avatars/` 解析，与插件资源目录无关。本地文件访问仅授权消息 JSON 中的头像文件。

飞书主题中，个人未填写 `avatar` 时使用姓名文字头像：中文取末尾两字、英文取名和姓首字母；日文姓名含假名时自动识别，纯汉字日文姓名可用 `"avatarLocale": "ja"` 指定。个人头像使用四种渐变背景与白色文字。

微信与飞书群聊会话填写 `isGroup: true`，收到的消息使用 `senderId` 引用顶层 `users[].id`。发送者姓名和头像均从该用户读取，多个群可以共享同一用户资料；不再在群内重复声明成员。自己发送的消息使用 `context.avatar`。所有用户头像文件也由宿主授权访问。微信气泡左右分布，飞书继续支持全部左对齐与左右分布。

`context.users` 是用户资料，`context.sessions` 是会话视图（个人头像从用户资料派生）。为兼容旧 API v1 插件，`context.contacts` 保留为同一会话视图的别名，`defaultContacts` 和 `data-contact-id` 点击接口仍可使用；这些兼容名称不写入新 JSON。

飞书的机器人标签仅由 `isBot: true` 控制；省略或填写 `false` 时不显示，不根据 `id` 或 `icon` 推断。会话摘要不会触发通话总结等额外内容，消息不自动显示已读标记。

飞书的 `pinned: true` 会话同时出现在上方置顶区和完整会话列表，两处共享同一条 JSON 记录及选中状态。
