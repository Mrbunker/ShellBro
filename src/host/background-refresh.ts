import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export const BACKGROUND_REFRESH_INTERVAL = 5 * 60 * 1000;

export function startBackgroundRefresh(
  refresh: () => void,
  signal?: AbortSignal,
) {
  const native = isTauri();
  let stopped = false;
  const timer = setInterval(async () => {
    try {
      const foreground = native
        ? await getCurrentWindow().isFocused()
        : !document.hidden && document.hasFocus();
      if (!stopped && !foreground) refresh();
    } catch (error) {
      console.error("检查后台刷新状态失败", error);
    }
  }, BACKGROUND_REFRESH_INTERVAL);
  const stop = () => {
    stopped = true;
    clearInterval(timer);
  };
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  return stop;
}
