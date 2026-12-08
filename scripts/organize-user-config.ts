import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { validateConversation } from "../src/chat-messages.ts";

const names: Record<string, string> = {
  "group-one.jpg": "wx-group-1.jpg",
  "group-two.jpg": "wx-group-2.jpg",
  "chat-group.png": "wx-group-3.png",
  "food-group.png": "wx-group-4.png",
  "su-xiaobo.jpg": "wx-user-1.jpg",
  "colleague.jpg": "wx-user-2.jpg",
  "pepper.jpg": "wx-user-4.jpg",
  "share.jpg": "wx-user-5.jpg",
  "file-transfer.jpg": "wx-file-transfer.jpg",
  "service.svg": "wx-service.svg",
  "official.svg": "wx-official.svg",
  "payment.svg": "wx-payment.svg",
  "feishu-self.svg": "fs-user-1.svg",
};
async function readOptional(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function organizeUserConfiguration(root: string) {
  const avatarDirectory = path.join(root, "avatars");
  const files = await readdir(avatarDirectory);
  const aliasPath = path.join(root, "state/avatar-renames.json");
  const prior = await readOptional(aliasPath);
  const aliases: Record<string, string> = prior
    ? JSON.parse(prior.toString()).aliases
    : {};
  const planned: [string, string][] = [];
  const destinations = new Map<string, Buffer>();
  for (const name of files) {
    const target =
      names[name] ||
      (/^self-imported-.*\.jpg$/.test(name) ? "wx-user-3.jpg" : undefined);
    if (!target) continue;
    const bytes = await readFile(path.join(avatarDirectory, name));
    const existing = await readOptional(path.join(avatarDirectory, target));
    if (existing && !bytes.equals(existing))
      throw new Error(`目标头像已存在且内容不同：${target}`);
    const other = destinations.get(target);
    if (other && !other.equals(bytes))
      throw new Error(`多个头像的目标名称冲突：${target}`);
    destinations.set(target, bytes);
    aliases[name] = target;
    planned.push([name, target]);
  }
  const backup = path.join(
    root,
    "state/legacy-backup/config-cleanup",
    new Date().toISOString().replace(/[:.]/g, "-"),
  );
  const updates: { file: string; original: Buffer; next: string }[] = [];
  const missing = new Set<string>();
  for (const theme of await readdir(path.join(root, "themes"), {
    withFileTypes: true,
  })) {
    if (!theme.isDirectory()) continue;
    for (const name of ["messages.json", "messages.draft.txt"]) {
      const file = path.join(root, "themes", theme.name, name);
      const original = await readOptional(file);
      if (!original) continue;
      let data;
      try {
        const input = JSON.parse(original.toString());
        if (Array.isArray(input))
          throw new Error("请先在应用中迁移旧的纯消息数组配置");
        data = validateConversation(input);
      } catch (error) {
        if (name.endsWith(".txt")) continue;
        throw error;
      }
      for (const person of [...data.sessions, ...data.users]) {
        if (person.avatar && !person.avatar.startsWith("plugin:")) {
          const relative = person.avatar.startsWith(avatarDirectory + path.sep)
            ? path
                .relative(avatarDirectory, person.avatar)
                .split(path.sep)
                .join("/")
            : person.avatar.replace(/^avatars\//, "");
          const renamed = aliases[relative];
          if (renamed) person.avatar = renamed;
          else if (
            !/^https?:\/\//i.test(relative) &&
            !path.isAbsolute(relative) &&
            !files.includes(relative)
          )
            missing.add(relative);
        }
        if ("icon" in person && person.icon && aliases[`${person.icon}.svg`]) {
          person.avatar = aliases[`${person.icon}.svg`];
          delete person.icon;
        }
      }
      data = validateConversation(data);
      const next = JSON.stringify(data, null, 2) + "\n";
      if (
        JSON.stringify(JSON.parse(original.toString())) !== JSON.stringify(data)
      )
        updates.push({ file, original, next });
    }
  }
  // Validate all destinations and configurations before renaming any files.
  for (const update of updates)
    if (!(await readFile(update.file)).equals(update.original))
      throw new Error(`配置正在修改，请重试：${update.file}`);
  await mkdir(path.join(root, "state"), { recursive: true });
  if (planned.length || updates.length)
    await mkdir(backup, { recursive: true });
  for (const [source, target] of planned) {
    await mkdir(path.join(backup, "avatars"), { recursive: true });
    await copyFile(
      path.join(avatarDirectory, source),
      path.join(backup, "avatars", source),
    );
    const existing = await readOptional(path.join(avatarDirectory, target));
    if (existing) {
      if (!existing.equals(await readFile(path.join(avatarDirectory, source))))
        throw new Error(`目标头像被修改：${target}`);
      await rm(path.join(avatarDirectory, source));
    } else
      await rename(
        path.join(avatarDirectory, source),
        path.join(avatarDirectory, target),
      );
  }
  for (const update of updates) {
    const originalPath = path.join(backup, path.relative(root, update.file));
    await mkdir(path.dirname(originalPath), { recursive: true });
    await writeFile(originalPath, update.original);
    const temporary = `${update.file}.cleanup.tmp`;
    await writeFile(temporary, update.next);
    await rename(temporary, update.file);
  }
  const fingerprints: Record<string, string> = {};
  for (const [, target] of planned)
    fingerprints[target] = createHash("sha256")
      .update(await readFile(path.join(avatarDirectory, target)))
      .digest("hex");
  const report = {
    aliases,
    renamed: planned.length,
    updated: updates.length,
    missing: [...missing],
    fingerprints,
  };
  const temporary = `${aliasPath}.tmp`;
  await writeFile(temporary, JSON.stringify(report, null, 2) + "\n");
  await rename(temporary, aliasPath);
  return report;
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
  const report = await organizeUserConfiguration(root);
  console.log(
    JSON.stringify(
      {
        aliases: report.aliases,
        renamed: report.renamed,
        updated: report.updated,
        missing: report.missing,
      },
      null,
      2,
    ),
  );
}
