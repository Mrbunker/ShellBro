import { addressSettings } from "../address-settings.js";
import "./theme.css";

export default {
  apiVersion: 1,
  version: "1.0.0",
  entry: "plugin.js",
  styles: [],
  settings: addressSettings,
  id: "minimal",
  name: "简洁",
  renderShell({ sdk }) {
    return `<main class="minimal-shell">
      <header class="minimal-toolbar" data-tauri-drag-region>${sdk.addressForm()}${sdk.settingsButton({ className: "minimal-settings" })}</header>
      <div data-browser-slot></div>
    </main>`;
  },
  renderStart() {
    return "";
  },
};
