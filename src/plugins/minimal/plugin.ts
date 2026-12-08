import type { ThemeDefinition } from "../../types.ts";
import "./theme.css";

export default {
  apiVersion: 1,
  version: "1.0.0",
  entry: "plugin.js",
  styles: [],
  settings: [],
  id: "minimal",
  name: "简洁",
  renderShell({ sdk }) {
    return `<main class="minimal-shell">
      <div class="minimal-titlebar window-drag" data-tauri-drag-region></div>
      <header class="minimal-toolbar" data-tauri-drag-region>${sdk.addressForm()}${sdk.settingsButton({ className: "minimal-settings" })}</header>
      <div data-browser-slot></div>
    </main>`;
  },
  renderStart() {
    return "";
  },
} satisfies ThemeDefinition;
