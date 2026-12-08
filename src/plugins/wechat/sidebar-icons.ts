import chat from "./icons/bubble_circle_filled.svg?raw";
import contacts from "./icons/person_list_regular.svg?raw";
import cube from "./icons/favorites_regular.svg?raw";
import compass from "./icons/discover_regular.svg?raw";

// WeChat for macOS 4.2.1, wedesign.rcc / gui/wedesign/common.
// Preserve the original 24px viewBox, paths and built-in optical spacing.
// Only the fill color is adapted to the theme's currentColor.
const glyphs = { chat, contacts, cube, compass };

export function sidebarIcon(name: keyof typeof glyphs) {
  return glyphs[name].replace(
    "<svg ",
    `<svg class="icon wc-nav-icon wc-nav-icon--${name}" aria-hidden="true" `,
  );
}
