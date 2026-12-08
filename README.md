# ShellBro

基于 Tauri 2

## 开发与检查

使用 Node.js 22.13+（22.x）或 24+，先运行 `npm ci` 安装依赖。

- `npm run dev`：启动前端开发服务。
- `npm run build`：先检查类型，再构建前端。
- `npm run typecheck`：运行 TypeScript 类型检查。
- `npm run lint` / `npm run lint:fix`：检查代码 / 自动修复可修复的问题。
- `npm run format` / `npm run format:check`：格式化代码 / 检查格式。
- `npm test`：运行单元测试。
- `npm run plugin:example -- <新输出目录>`：将 TypeScript 插件示例导出为可安装的插件。
- `npm run check`：依次运行类型、lint、格式和单元测试检查。

应用源码、组件、测试、构建脚本与插件示例全部使用 TypeScript，启用严格类型检查和未使用变量检查。ESLint 同时检查 React Hooks 的使用及依赖。原生网页注入脚本在构建时从 `.ts` 编译成 JavaScript；直接运行 Cargo 也需要先执行 `npm ci`。

## 仓库插件安装

在设置 → 通用 → 安装主题插件中输入 HTTPS 或 SSH Git 仓库 URL，例如 `https://github.com/owner/theme-repo.git` 或 `git@example.com:team/theme.git`。

## 配置文件

设置、主题消息和自定义头像保存到系统应用数据目录。macOS 位于 `~/Library/Application Support/com.shellbrowser.desktop/`；目录结构、手动编辑及迁移说明见 [docs/configuration.md](docs/configuration.md)。

## 编写与导出插件

见 [docs/plugins.md](docs/plugins.md)。

## 内置主题

- [简洁](src/plugins/minimal/README.md)
- [微信](src/plugins/wechat/README.md)
- [飞书](src/plugins/feishu/README.md)
