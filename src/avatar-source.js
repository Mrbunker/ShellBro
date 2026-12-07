import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";

export function parseAvatarSource(source) {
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
      "avatar 必须是插件相对文件名、http/https 链接或本地绝对路径",
    );
  }
  return { kind: "relative", value };
}

export function resolveAvatarSource(
  source,
  asset,
  { native = isTauri(), convert = convertFileSrc } = {},
) {
  const { kind, value } = parseAvatarSource(source);
  if (kind === "remote") return value;
  if (kind === "local")
    return native ? convert(value) : asset("avatars/self.jpg");
  return asset(value.startsWith("avatars/") ? value : `avatars/${value}`);
}

export function localAvatarPaths(contacts) {
  return [
    ...new Set(
      contacts
        .filter((contact) => !contact.icon && contact.avatar)
        .map((contact) => parseAvatarSource(contact.avatar))
        .filter((source) => source.kind === "local")
        .map((source) => source.value),
    ),
  ];
}

export async function authorizeAvatarSources(contacts) {
  if (!isTauri()) return;
  const paths = localAvatarPaths(contacts);
  if (paths.length) await invoke("allow_avatar_files", { paths });
}
