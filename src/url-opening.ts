import { configurationStorage } from "./config-store.ts";
import type { OpenMode } from "./types.ts";
const KEY = "shell-browser.url-opening";
export function loadOpenMode() {
  return configurationStorage.getItem(KEY) === "external" ? "external" : "app";
}
export function saveOpenMode(mode: OpenMode) {
  if (!["app", "external"].includes(mode))
    throw new Error("网址打开方式不正确");
  configurationStorage.setItem(KEY, mode);
}
