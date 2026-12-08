import { build } from "esbuild";
import { fileURLToPath } from "node:url";

export type PageScriptName = "site-css" | "mobile-screen" | "url-policy";
export async function compilePageScript(name: PageScriptName): Promise<string> {
  const result = await build({
    entryPoints: [
      fileURLToPath(new URL(`../src/host/${name}.ts`, import.meta.url)),
    ],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    write: false,
    legalComments: "inline",
  });
  return result.outputFiles[0].text;
}
