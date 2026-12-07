import { addressSettings } from "../src/plugins/address-settings.js";
import { build } from "vite";
import { cp, mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const id = process.argv[2];
if (!["minimal", "wechat"].includes(id))
  throw new Error("用法：npm run plugin:export -- minimal|wechat [输出目录]");
const outDir = path.resolve(
  process.argv[3] || path.join(root, "artifacts", "plugin-repos", id),
);
try {
  await access(outDir);
  throw new Error("输出目录已存在，请使用一个新目录");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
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
      entry: path.join(root, "src/plugins", id, "plugin.js"),
      formats: ["es"],
      fileName: () => "theme.mjs",
    },
  },
});
const output = (Array.isArray(result) ? result[0] : result).output;
const manifest = {
  apiVersion: 1,
  id: `theme-${id}`,
  name: id === "wechat" ? "微信（仓库版）" : "简洁（仓库版）",
  version: "1.0.0",
  entry: "theme.mjs",
  styles: output
    .filter((file) => file.type === "asset" && file.fileName.endsWith(".css"))
    .map((file) => file.fileName),
  features: id === "wechat" ? ["avatar", "messages"] : [],
  settings: addressSettings,
};
if (id === "wechat") {
  manifest.defaultAvatar = "avatars/self.jpg";
  await cp(path.join(root, "public/avatars"), path.join(outDir, "avatars"), {
    recursive: true,
  });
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
  `# ${manifest.name}\n\n将这个目录作为独立 Git 仓库，提交全部文件后，在 shell-bro 设置中输入仓库 URL 安装。\n`,
);
console.log(`已导出独立插件仓库文件：${outDir}`);
