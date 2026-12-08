import type { PluginManifest } from "../src/types.ts";
import { build } from "vite";
import { cp, mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const id = process.argv[2];
if (!["minimal", "wechat", "feishu"].includes(id))
  throw new Error(
    "用法：npm run plugin:export -- minimal|wechat|feishu [输出目录]",
  );
const outDir = path.resolve(
  process.argv[3] || path.join(root, "artifacts", "plugin-repos", id),
);
try {
  await access(outDir);
  throw new Error("输出目录已存在，请使用一个新目录");
} catch (error) {
  if (
    !(error instanceof Error) ||
    !("code" in error) ||
    error.code !== "ENOENT"
  )
    throw error;
}
await mkdir(outDir, { recursive: true });
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    target: "es2022",
    lib: {
      entry: path.join(root, "src/plugins", id, "plugin.ts"),
      formats: ["es"],
      fileName: () => "theme.mjs",
    },
  },
});
const bundle = Array.isArray(result) ? result[0] : result;
if (!("output" in bundle)) throw new Error("插件导出不支持 watch 构建");
const output = bundle.output;
const manifest: PluginManifest = {
  apiVersion: 1,
  id: `theme-${id}`,
  name:
    id === "feishu"
      ? "飞书（仓库版）"
      : id === "wechat"
        ? "微信（仓库版）"
        : "简洁（仓库版）",
  version: "1.0.0",
  entry: "theme.mjs",
  styles: output
    .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
    .map((file) => file.fileName),
  features: id !== "minimal" ? ["avatar", "messages"] : [],
  settings:
    id === "feishu"
      ? (await import("../src/plugins/feishu/settings.ts")).feishuSettings
      : [],
};
if (id !== "minimal") {
  await cp(path.join(root, "public/ui-icons"), path.join(outDir, "ui-icons"), {
    recursive: true,
  });
}
await writeFile(
  path.join(outDir, "plugin.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
await writeFile(
  path.join(outDir, "README.md"),
  `# ${manifest.name}\n\n将这个目录作为独立 Git 仓库，提交全部文件后，在 ShellBro 设置中输入仓库 URL 安装。\n`,
);
console.log(`已导出独立插件仓库文件：${outDir}`);
