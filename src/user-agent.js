export const USER_AGENT_KEY = "shell-browser.user-agent";

const CUSTOM_KEY = "shell-browser.custom-user-agent";
export function loadUserAgent() {
  const mode = localStorage.getItem(USER_AGENT_KEY);
  return ["desktop", "mobile", "custom"].includes(mode) ? mode : "desktop";
}
export function saveUserAgent(mode) {
  if (!["desktop", "mobile", "custom"].includes(mode))
    throw new Error("UA 模式不正确");
  localStorage.setItem(USER_AGENT_KEY, mode);
}
export function loadCustomUserAgent() {
  return localStorage.getItem(CUSTOM_KEY) || "";
}
export function validateCustomUserAgent(value, required = true) {
  const agent = value.trim();
  if (required && !agent) throw new Error("请输入自定义 UA");
  if (new TextEncoder().encode(agent).length > 1024 || /[\r\n\0]/.test(agent))
    throw new Error("UA 不能包含换行，长度最多 1024 字节");
  return agent;
}
export function saveCustomUserAgent(value) {
  localStorage.setItem(CUSTOM_KEY, validateCustomUserAgent(value, false));
}
export function mobileUserAgent(desktopAgent = navigator.userAgent) {
  const chrome = desktopAgent.match(/Chrome\/([\d.]+)/)?.[1];
  return chrome
    ? `Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Mobile Safari/537.36`
    : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
}
