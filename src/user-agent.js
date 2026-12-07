export const USER_AGENT_KEY = "shell-browser.user-agent";

export function loadUserAgent() {
  return localStorage.getItem(USER_AGENT_KEY) === "mobile"
    ? "mobile"
    : "desktop";
}
export function saveUserAgent(mode) {
  if (!["desktop", "mobile"].includes(mode)) throw new Error("UA 模式不正确");
  localStorage.setItem(USER_AGENT_KEY, mode);
}
export function mobileUserAgent(desktopAgent = navigator.userAgent) {
  const chrome = desktopAgent.match(/Chrome\/([\d.]+)/)?.[1];
  return chrome
    ? `Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Mobile Safari/537.36`
    : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1";
}
