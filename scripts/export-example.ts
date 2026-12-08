import { build } from "esbuild";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, "examples/theme-plugin");
const outDir = path.resolve(
  process.argv[2] || path.join(root, "artifacts/plugin-repos/paper"),
);
const result = await build({
  entryPoints: [path.join(source, "theme.ts")],
  bundle: true,
  format: "esm",
  target: "es2022",
  write: false,
});
await mkdir(path.dirname(outDir), { recursive: true });
// Existing exports stay intact; choose a new output directory to rebuild.
await mkdir(outDir);
await writeFile(path.join(outDir, "theme.mjs"), result.outputFiles[0].text);
for (const name of ["plugin.json", "theme.css", "README.md"]) {
  await cp(path.join(source, name), path.join(outDir, name));
}
console.log(`已导出插件示例：${outDir}`);
