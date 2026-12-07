const KEY = "shell-browser.url-opening";
export function loadOpenMode() {
  return localStorage.getItem(KEY) === "external" ? "external" : "app";
}
export function saveOpenMode(mode) {
  if (!["app", "external"].includes(mode))
    throw new Error("网址打开方式不正确");
  localStorage.setItem(KEY, mode);
}
