import { configurationStorage } from "./config-store.ts";
export type Appearance = "system" | "light" | "dark";
const KEY = "shell-browser.appearance";

export function loadAppearance(): Appearance {
  const value = configurationStorage.getItem(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

export function applyAppearance(mode = loadAppearance()) {
  const color =
    mode === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : mode;
  document.documentElement.style.colorScheme = color;
  document.documentElement.dataset.colorScheme = color;
}

export function saveAppearance(mode: Appearance) {
  configurationStorage.setItem(KEY, mode);
  applyAppearance(mode);
}

export function initializeAppearance() {
  const refresh = () => applyAppearance();
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const storage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) refresh();
  };
  refresh();
  media.addEventListener("change", refresh);
  window.addEventListener("storage", storage);
  return () => {
    media.removeEventListener("change", refresh);
    window.removeEventListener("storage", storage);
  };
}
