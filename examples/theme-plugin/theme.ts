import type { ThemeImplementation } from "../../src/types.ts";
export default {
  renderShell({ sdk, settings }) {
    return `<main class="paper-theme" style="--paper-bg:${sdk.escapeHtml(settings.background)}"><header data-tauri-drag-region>${sdk.addressForm()}${sdk.settingsButton({ className: "paper-settings" })}</header><div data-browser-slot></div></main>`;
  },
  renderStart() {
    return "";
  },
} satisfies ThemeImplementation;
