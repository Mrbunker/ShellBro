import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { validateConversation } from "../src/chat-messages.ts";
import {
  groupAvatarFiles,
  groupAvatarIndex,
  groupAvatarSvg,
} from "../src/plugins/feishu/group-avatar.ts";

async function optional(file: string) {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function refreshUserAvatars(root: string, archive: string) {
  const avatars = path.join(root, "avatars");
  await mkdir(avatars, { recursive: true });
  const archived: string[] = [];
  async function archiveFile(file: string) {
    const target = path.join(archive, path.relative(root, file));
    await mkdir(path.dirname(target), { recursive: true });
    await rename(file, target);
    archived.push(path.relative(root, file));
  }
  const aliasesPath = path.join(root, "state/avatar-renames.json");
  const aliasOriginal = await optional(aliasesPath);
  const aliases: Record<string, string> = aliasOriginal
    ? (JSON.parse(aliasOriginal).aliases ?? {})
    : {};
  const updates: { file: string; original: string; next: string }[] = [];
  for (const name of ["messages.json", "messages.draft.txt"]) {
    const file = path.join(root, "themes/feishu", name);
    const original = await optional(file);
    if (!original) continue;
    let data;
    try {
      data = validateConversation(JSON.parse(original));
    } catch (error) {
      if (name.endsWith(".txt")) continue;
      throw error;
    }
    for (const contact of data.sessions) {
      const relative =
        typeof contact.avatar === "string"
          ? contact.avatar.startsWith(avatars + path.sep)
            ? path.relative(avatars, contact.avatar)
            : contact.avatar.replace(/^avatars\//, "")
          : "";
      const oldGroup = /^(?:group|fs-group(?:-\d+)?)\.(?:jpe?g|png|svg)$/i.test(
        relative,
      );
      const group =
        contact.isGroup ??
        (contact.icon === "group" ||
          contact.icon === "group-avatar" ||
          contact.members !== undefined ||
          oldGroup);
      if (!group || (!oldGroup && contact.avatar)) continue;
      const numbered = relative.match(/^fs-group-([1-4])\./);
      const index = numbered
        ? Number(numbered[1]) - 1
        : groupAvatarIndex(contact.id || contact.name);
      contact.avatar = groupAvatarFiles[index];
      contact.isGroup = true;
      if (["group", "group-avatar", "initial"].includes(contact.icon ?? ""))
        delete contact.icon;
      if (relative && relative !== contact.avatar)
        aliases[relative] = contact.avatar;
    }
    data = validateConversation(data);
    if (JSON.stringify(data) !== JSON.stringify(JSON.parse(original)))
      updates.push({
        file,
        original,
        next: JSON.stringify(data, null, 2) + "\n",
      });
  }
  for (const update of updates)
    if ((await readFile(update.file, "utf8")) !== update.original)
      throw new Error(`配置在处理期间发生变化：${update.file}`);
  for (const [index, file] of groupAvatarFiles.entries()) {
    const target = path.join(avatars, file);
    const next = groupAvatarSvg(index) + "\n";
    const original = await optional(target);
    if (original !== undefined && original !== next) await archiveFile(target);
    if (original !== next) await writeFile(target, next);
  }
  for (const update of updates) {
    if ((await readFile(update.file, "utf8")) !== update.original)
      throw new Error(`配置在处理期间发生变化：${update.file}`);
    await archiveFile(update.file);
    await writeFile(update.file, update.next);
  }

  const used = new Set([
    "self.jpg",
    "self.png",
    "self.webp",
    ...groupAvatarFiles,
  ]);
  const files = await readdir(avatars);
  const addReference = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(addReference);
      return;
    }
    if (value && typeof value === "object") {
      Object.values(value).forEach(addReference);
      return;
    }
    if (typeof value !== "string" || /^(?:https?:|data:)/i.test(value)) return;
    const relative = value.startsWith(avatars + path.sep)
      ? path.relative(avatars, value)
      : value.replace(/^avatars\//, "");
    const resolved = aliases[relative] || relative;
    if (files.includes(resolved)) used.add(resolved);
    if (aliases[`${relative}.svg`]) used.add(aliases[`${relative}.svg`]);
  };
  const scannedConfigurations: { file: string; raw: string }[] = [];
  async function scan(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!["avatars", "legacy-backup", "theme-plugins"].includes(entry.name))
          await scan(file);
      } else if (
        /\.(?:json|txt)$/.test(entry.name) &&
        !["avatar-renames.json", "avatars-migrated.json"].includes(entry.name)
      ) {
        const raw = await readFile(file, "utf8");
        if (
          file === path.join(root, "config.json") ||
          file.startsWith(path.join(root, "themes") + path.sep)
        )
          scannedConfigurations.push({ file, raw });
        try {
          addReference(JSON.parse(raw));
        } catch {
          for (const name of files) if (raw.includes(name)) used.add(name);
        }
      }
    }
  }
  await scan(root);
  for (const { file, raw } of scannedConfigurations)
    if ((await readFile(file, "utf8")) !== raw)
      throw new Error(`清理前配置发生变化：${file}`);
  const unused = files.filter(
    (file) =>
      /\.(?:jpe?g|png|webp|gif|svg|avif|ico)$/i.test(file) && !used.has(file),
  );
  for (const file of unused) await archiveFile(path.join(avatars, file));
  for (const [name, target] of Object.entries(aliases))
    if (!used.has(target)) delete aliases[name];
  const nextAliases = JSON.stringify({ aliases }, null, 2) + "\n";
  if (aliasOriginal !== nextAliases) {
    if ((await optional(aliasesPath)) !== aliasOriginal)
      throw new Error("清理期间头像名称映射发生变化");
    if (aliasOriginal !== undefined) await archiveFile(aliasesPath);
    await mkdir(path.dirname(aliasesPath), { recursive: true });
    await writeFile(aliasesPath, nextAliases);
  }
  for (const name of ["legacy-backup", "avatars-migrated.json"]) {
    const file = path.join(root, "state", name);
    try {
      await archiveFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return {
    groupAvatars: groupAvatarFiles,
    updated: updates.length,
    unused,
    archived,
    archive,
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const root =
    process.argv[2] ||
    path.join(
      homedir(),
      "Library/Application Support/com.shellbrowser.desktop",
    );
  const archive = path.join(
    homedir(),
    ".Trash",
    `ShellBro-config-cleanup-${Date.now()}`,
  );
  console.log(JSON.stringify(await refreshUserAvatars(root, archive), null, 2));
}
