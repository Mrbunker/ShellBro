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

ID 使用小写字母、数字和连字符，以字母开头，最长 64 字符。`minimal` 和 `wechat` 为内置主题保留。文件路径必须相对仓库根目录，不能包含上级目录或符号链接。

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

CSS 使用主题自己的 class，以免影响其他主题。仓库 CSS 只在该主题激活时启用。ES module 可以相对导入仓库内的其他 JS；npm 依赖和 JSX 应在发布前打包，浏览器不能直接解析裸包名或源码 JSX。

## SDK 与数据

| 字段                                            | 用途                         |
| ----------------------------------------------- | ---------------------------- |
| `sdk.escapeHtml(value)`                         | 转义放入 HTML 的文字         |
| `sdk.icon(name)`                                | 宿主提供的 SVG 图标          |
| `sdk.asset('avatars/me.jpg')`                   | 当前插件资源 URL             |
| `sdk.minutesAgo(minutes)`                       | 相对本次会话系统时间的时间戳 |
| `sdk.timeMarkup(timestamp, className, compact)` | 可自动刷新的时间节点         |
| `sdk.refreshTimes(root)`                        | 刷新时间显示                 |
| `settings`                                      | 当前插件声明的设置值         |
| `avatar`                                        | 用户头像 URL                 |
| `messages`                                      | 当前插件的聊天消息数组       |

需要头像设置时在清单中声明 `"features": ["avatar"]`，并可用 `defaultAvatar` 指向仓库内默认图片。输出自己的头像节点时使用 `data-self-avatar`，宿主会同步修改。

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

`switch` 使用 UI SDK Switch，默认值为布尔值。声明 `{"key":"hideCurrentUrl","type":"switch","label":"输入框不展示当前 URL","default":false}` 可让宿主按当前插件的设置隐藏地址栏里的当前网址；内置简洁、微信及其仓库导出版本均包含此项，设置按插件 ID 独立保存。

正确的输入自动保存并更新主题。JSON 错误显示在字段下，保留已生效值。卸载主题保留其设置，重新安装相同 ID 后恢复。

消息 JSON 编辑器使用 `{ "contacts": [...], "messages": [...] }`。旧的消息数组仍可读取，编辑器会自动补上默认会话列表。会话字段包含 `id`、`name`、`avatar` 或 `icon`、`preview`、`minutesAgo`，以及 `pinned`、`active`、`unread`、`muted` 布尔值。`active` 代表聊天面板展示的会话，最多一个。头像支持插件头像目录下的文件名、http/https 图片 URL 或本地绝对路径；`contacts` 或 `messages` 可以分别设为空数组。

头像示例：`"avatar": "su-xiaobo.jpg"`、`"avatar": "https://example.com/avatar.jpg"`、`"avatar": "/Users/yourname/Pictures/avatar.png"`。相对文件名自动补上 `avatars/`，也可直接写 `avatars/su-xiaobo.jpg`；Windows 路径在 JSON 中需转义反斜杠，例如 `"avatar": "C:\\Users\\yourname\\Pictures\\avatar.png"`。本地绝对路径在桌面应用中通过 Tauri asset 协议加载，浏览器预览显示默认头像。`icon` 字段优先于 `avatar`，使用自定义头像时移除 `icon`。

`sdk.avatar(source)` 将上述三种头像来源解析成可用于 `img.src` 的地址。会话列表与聊天消息均应使用此接口；相对资源通过当前插件的 `sdk.asset()` 解析。本地文件访问仅授权消息 JSON 中的头像文件。
