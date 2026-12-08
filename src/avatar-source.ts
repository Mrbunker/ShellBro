import {
  configurationDirectory,
  configurationAvatarAliases,
} from "./config-store.ts";
import { generatedAvatar } from "./generated-avatar.ts";
import type { ChatUser, Contact } from "./types.ts";
import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";

export function parseAvatarSource(source: unknown): {
  kind: "remote" | "local" | "relative";
  value: string;
} {
  if (typeof source !== "string" || !source.trim() || /[\0\r\n]/.test(source)) {
    throw new Error("avatar 必须是头像文件名、http/https 链接或本地绝对路径");
  }
  const value = source.trim();
  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value);
    if (!url.hostname) throw new Error("avatar 网络地址不正确");
    return { kind: "remote", value: url.href };
  }
  if (
    value.startsWith("/") ||
    /^[a-z]:[\\/]/i.test(value) ||
    /^\\\\[^\\]+\\/.test(value)
  ) {
    return { kind: "local", value };
  }
  if (
    value.includes(":") ||
    value.includes("\\") ||
    value.split("/").some((part) => {
      try {
        const decoded = decodeURIComponent(part);
        return (
          !decoded ||
          decoded === "." ||
          decoded === ".." ||
          /[\\/]/.test(decoded)
        );
      } catch {
        return true;
      }
    })
  ) {
    throw new Error(
      "avatar 必须是用户头像目录相对文件名、http/https 链接或本地绝对路径",
    );
  }
  return { kind: "relative", value };
}

function avatarFilename(value: string, aliases = configurationAvatarAliases()) {
  const relative = value.replace(/^avatars\//, "");
  const renamed = aliases[relative] || relative;
  const parsed = parseAvatarSource(renamed);
  if (parsed.kind !== "relative")
    throw new Error("头像名称映射必须是相对文件名");
  return parsed.value.replace(/^avatars\//, "");
}

export function resolveAvatarSource(
  source: string,
  _asset: (path: string) => string,
  {
    native = isTauri(),
    convert = convertFileSrc,
    directory = configurationDirectory(),
    aliases = configurationAvatarAliases(),
    fallback = generatedAvatar(),
  } = {},
) {
  const { kind, value } = parseAvatarSource(source);
  if (kind === "remote") return value;
  if (kind === "local") return native ? convert(value) : fallback;
  const relative = avatarFilename(value, aliases);
  return native
    ? convert(`${directory.replace(/[\\/]$/, "")}/avatars/${relative}`)
    : fallback;
}

export function localAvatarPaths(
  contacts: Pick<Contact, "avatar" | "icon" | "members">[],
  directory = configurationDirectory(),
) {
  return [
    ...new Set(
      contacts
        .flatMap((contact) => [contact, ...(contact.members ?? [])])
        .flatMap((contact) => {
          const icon = "icon" in contact ? contact.icon : undefined;
          const source = icon
            ? ["service", "official", "payment"].includes(icon)
              ? `${icon}.svg`
              : undefined
            : contact.avatar;
          if (!source) return [];
          const { kind, value } = parseAvatarSource(source);
          if (kind === "remote") return [];
          if (kind === "local") return [value];
          return [
            `${directory.replace(/[\\/]$/, "")}/avatars/${avatarFilename(value)}`,
          ];
        }),
    ),
  ];
}

export async function authorizeAvatarSources(
  contacts: Pick<Contact, "avatar" | "icon" | "members">[],
  users: ChatUser[] = [],
) {
  if (!isTauri()) return;
  const paths = localAvatarPaths([...contacts, ...users]);
  if (paths.length) await invoke("allow_avatar_files", { paths });
}

export function mountAvatarFallbacks(root: HTMLElement) {
  const recover = (event: Event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.dataset.avatarFallback)
      return;
    if (image.getAttribute("src") !== image.dataset.avatarFallback)
      image.src = image.dataset.avatarFallback;
  };
  root.addEventListener("error", recover, true);
  // Rendering may finish after a cached failure has already fired its error event.
  root
    .querySelectorAll<HTMLImageElement>("img[data-avatar-fallback]")
    .forEach((image) => {
      if (
        image.complete &&
        !image.naturalWidth &&
        image.getAttribute("src") !== image.dataset.avatarFallback
      )
        image.src = image.dataset.avatarFallback!;
    });
  return () => root.removeEventListener("error", recover, true);
}
