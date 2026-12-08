import type { ThemeContext } from "../../types.ts";
import { officialIcons } from "./official-icons.ts";

export function feishuIcon(sdk: ThemeContext["sdk"], name: string) {
  const markup = officialIcons[name];
  return markup
    ? markup.replace(
        "<svg ",
        `<svg class="icon fs-official-icon" data-feishu-icon="${name}" aria-hidden="true" `,
      )
    : sdk.icon(name);
}
