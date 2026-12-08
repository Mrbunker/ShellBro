import type { Contact, ThemeContext } from "../../types.ts";
import { feishuIcon } from "./icons.ts";
import { groupAvatarIndex, groupAvatarSvg } from "./group-avatar.ts";

// Keep the four personal palette colors, with lighter stops for a soft gradient.
export const userAvatarColors = ["#346ff8", "#8846fa", "#01ccb1", "#f89019"];
const gradientStarts = ["#719cff", "#b57bff", "#55dfcc", "#ffbf64"];
export type AvatarLocale = "zh" | "en" | "ja";

export function userAvatarText(name: string, locale?: AvatarLocale) {
  const normalized = name.trim().replace(/\s+/gu, " ");
  if (!normalized) return { text: "我", latin: false };
  if (
    locale === "ja" ||
    /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(normalized)
  )
    return { text: Array.from(normalized)[0], latin: false };
  const han = normalized.match(/\p{Script=Han}/gu);
  if (locale !== "en" && han?.length)
    return { text: han.slice(-2).join(""), latin: false };
  const words = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  return {
    text:
      words.length > 1
        ? (
            Array.from(words[0]!)[0] + Array.from(words.at(-1)!)[0]
          ).toUpperCase()
        : Array.from(words[0] || normalized)[0].toUpperCase(),
    latin: true,
  };
}

export function userAvatarSvg(
  name: string,
  locale?: AvatarLocale,
  identity = name,
) {
  const { text, latin } = userAvatarText(name, locale);
  const hash = Array.from(identity).reduce(
    (value, character) => (value * 31 + character.codePointAt(0)!) >>> 0,
    0,
  );
  const escaped = text.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
  const colorIndex = hash % userAvatarColors.length;
  // Compact avatars leave more space around the initials (35% CJK, 38% Latin).
  const fontSize = latin ? 244 : 224;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640"><defs><linearGradient id="avatar-background" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${gradientStarts[colorIndex]}"/><stop offset="100%" stop-color="${userAvatarColors[colorIndex]}"/></linearGradient></defs><rect width="640" height="640" fill="url(#avatar-background)"/><text x="320" y="320" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-family="PingFang SC, -apple-system, BlinkMacSystemFont, sans-serif" font-weight="500" font-size="${fontSize}">${escaped}</text></svg>`;
}

export function renderFeishuAvatar(
  sdk: ThemeContext["sdk"],
  contact: Partial<Contact>,
  self?: string,
) {
  const esc = sdk.escapeHtml;
  const kind =
    contact.icon === "robot"
      ? "robot-avatar"
      : contact.icon === "shield"
        ? "shield-avatar"
        : contact.icon === "group"
          ? "group-avatar"
          : contact.icon;
  const group =
    contact.isGroup ??
    (kind === "group-avatar" || contact.members !== undefined);
  if (!self && group && (!kind || kind === "group-avatar")) {
    const name = contact.name || "群聊";
    const fallback = `data:image/svg+xml,${encodeURIComponent(groupAvatarSvg(groupAvatarIndex(contact.id || name)))}`;
    const source = contact.avatar
      ? sdk.avatar(contact.avatar, fallback)
      : fallback;
    return `<img class="fs-avatar fs-user-avatar" src="${esc(source)}" data-avatar-fallback="${esc(fallback)}" alt="${esc(name)}" />`;
  }
  if (!self && contact.icon && contact.icon !== "initial")
    return `<span class="fs-avatar fs-avatar-icon" data-avatar-kind="${esc(kind)}">${feishuIcon(sdk, kind!)}</span>`;
  const name = contact.name || "我";
  const fallback = `data:image/svg+xml,${encodeURIComponent(userAvatarSvg(name, contact.avatarLocale, contact.userId || contact.id || name))}`;
  const source =
    self || (contact.avatar ? sdk.avatar(contact.avatar, fallback) : fallback);
  return `<img class="fs-avatar fs-user-avatar" ${self ? "data-self-avatar" : ""} src="${esc(source)}" data-avatar-fallback="${esc(fallback)}" alt="${esc(name)}" />`;
}

export { mountAvatarFallbacks } from "../../avatar-source.ts";
