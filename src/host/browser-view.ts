import type { ReportError } from "../types.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";

export function createBrowserView(
  root: HTMLElement,
  reportError: ReportError,
  clearError?: (kind: string) => Promise<void>,
) {
  const native = isTauri();
  const overlays = new Set();
  let visibilityQueue = Promise.resolve();
  let layoutPending = false;
  let layoutAgain = false;
  let frame = 0;
  function setOverlay(reason: string, open: boolean) {
    if (open) overlays.add(reason);
    else overlays.delete(reason);
    const visible = overlays.size === 0;
    document.body.classList.toggle("browser-hidden", !visible);
    if (!native) return Promise.resolve();
    visibilityQueue = visibilityQueue
      .catch(reportError)
      .then(() => invoke<void>("set_browser_visible", { visible }));
    return visibilityQueue;
  }
  async function syncBounds() {
    if (!native) return;
    if (layoutPending) {
      layoutAgain = true;
      return;
    }
    const slot =
      root.querySelector("[data-native-content]") ||
      root.querySelector("[data-browser-slot]");
    if (!slot) return;
    const rect = slot.getBoundingClientRect();
    const x = Math.max(0, rect.x),
      y = Math.max(0, rect.y);
    const width =
      Math.min(rect.right, document.documentElement.clientWidth) - x;
    const height =
      Math.min(rect.bottom, document.documentElement.clientHeight) - y;
    if (width < 1 || height < 1) return;
    layoutPending = true;
    try {
      await invoke("set_browser_bounds", { x, y, width, height });
      await clearError?.("layout");
    } catch (error) {
      reportError(`网页区域布局失败：${error}`, "layout");
    } finally {
      layoutPending = false;
      if (layoutAgain) {
        layoutAgain = false;
        scheduleBounds();
      }
    }
  }
  function scheduleBounds() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(syncBounds);
  }
  return { setOverlay, syncBounds, scheduleBounds };
}
