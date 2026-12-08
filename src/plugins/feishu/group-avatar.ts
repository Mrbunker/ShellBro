import { officialIcons } from "./official-icons.ts";

export const groupAvatarColors = ["#32b6fa", "#448aff", "#9588fa", "#8acb00"];
export const groupAvatarFiles = groupAvatarColors.map(
  (_, index) => `fs-group-${index + 1}.svg`,
);

export function groupAvatarIndex(identity: string) {
  return (
    Array.from(identity).reduce(
      (value, character) => (value * 31 + character.codePointAt(0)!) >>> 0,
      0,
    ) % groupAvatarColors.length
  );
}

export function groupAvatarSvg(index: number) {
  const color = groupAvatarColors[index % groupAvatarColors.length];
  const artwork = officialIcons["group-avatar"]
    .replace(/^<svg[^>]*>/, "")
    .replace(/<\/svg>$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${color}"/><g fill="#ffffff" transform="translate(16 16) scale(0.106666667)">${artwork}</g></svg>`;
}
