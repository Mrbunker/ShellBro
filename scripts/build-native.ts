import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { compilePageScript } from "./page-script.ts";
import type { PageScriptName } from "./page-script.ts";

const outDir = process.argv[2];
if (!outDir) throw new Error("缺少原生脚本输出目录");
await mkdir(outDir, { recursive: true });
for (const name of [
  "site-css",
  "mobile-screen",
  "url-policy",
] satisfies PageScriptName[]) {
  await writeFile(
    path.join(outDir, `${name}.js`),
    await compilePageScript(name),
  );
}
