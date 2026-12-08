import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
  rename,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

async function exists(file: string) {
  try {
    return (await stat(file)).isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
async function imageFiles(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await imageFiles(file)));
    else if (
      entry.isFile() &&
      /\.(?:jpe?g|png|gif|webp|svg|avif|ico)$/i.test(entry.name)
    )
      files.push(file);
  }
  return files;
}

export async function migrateAvatarFiles(
  sourceDirectory: string,
  configurationDirectory: string,
) {
  const avatarDirectory = path.join(configurationDirectory, "avatars");
  const backupDirectory = path.join(
    configurationDirectory,
    "state/legacy-backup/avatar-migration",
    new Date().toISOString().replace(/[:.]/g, "-"),
  );
  await mkdir(avatarDirectory, { recursive: true });
  const migrated = new Map<string, string>();
  const missing = new Set<string>();
  let copied = 0;
  let updated = 0;
  async function importImage(source: string) {
    const bytes = await readFile(source);
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    const parsed = path.parse(source);
    let name = parsed.base;
    let target = path.join(avatarDirectory, name);
    if ((await exists(target)) && !(await readFile(target)).equals(bytes)) {
      name = `${parsed.name}-imported-${hash}${parsed.ext}`;
      target = path.join(avatarDirectory, name);
    }
    if (!(await exists(target))) {
      await copyFile(source, target);
      copied++;
    }
    if (!(await readFile(target)).equals(bytes))
      throw new Error(`头像校验失败：${target}`);
    return name;
  }
  for (const source of await imageFiles(sourceDirectory)) {
    migrated.set(
      path.relative(sourceDirectory, source).split(path.sep).join("/"),
      await importImage(source),
    );
  }
  async function migrateReference(source: string) {
    if (/^https?:\/\//i.test(source)) return source;
    if (path.isAbsolute(source)) {
      if (source.startsWith(avatarDirectory + path.sep))
        return path.relative(avatarDirectory, source).split(path.sep).join("/");
      if (await exists(source)) return importImage(source);
      missing.add(source);
      return source;
    }
    const relative = source.replace(/^avatars\//, "");
    if (migrated.has(relative)) return migrated.get(relative)!;
    if (await exists(path.join(avatarDirectory, relative))) return relative;
    missing.add(source);
    return source;
  }
  async function visit(value: unknown): Promise<void> {
    if (Array.isArray(value)) {
      for (const item of value) await visit(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    if (typeof item.avatar === "string")
      item.avatar = await migrateReference(item.avatar);
    if (typeof item.icon === "string") {
      const original = `${item.icon}.svg`;
      const imported = migrated.get(original);
      if (imported && imported !== original) {
        item.avatar = imported;
        delete item.icon;
      }
    }
    for (const child of Object.values(item)) await visit(child);
  }
  const themeDirectory = path.join(configurationDirectory, "themes");
  let themes: string[] = [];
  try {
    themes = (await readdir(themeDirectory, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  for (const theme of themes) {
    for (const name of [
      "messages.json",
      "messages.draft.txt",
      "settings.json",
    ]) {
      const file = path.join(themeDirectory, theme, name);
      if (!(await exists(file))) continue;
      const original = await readFile(file, "utf8");
      let data: unknown;
      try {
        data = JSON.parse(original);
      } catch {
        if (name.endsWith(".txt")) continue;
        throw new Error(`配置 JSON 无效：${file}`);
      }
      const before = JSON.stringify(data);
      await visit(data);
      if (JSON.stringify(data) === before) continue;
      if ((await readFile(file, "utf8")) !== original)
        throw new Error(`配置正在被修改，请重试迁移：${file}`);
      const backup = path.join(backupDirectory, "themes", theme, name);
      await mkdir(path.dirname(backup), { recursive: true });
      await writeFile(backup, original);
      const temporary = `${file}.avatar-migration.tmp`;
      await writeFile(temporary, JSON.stringify(data, null, 2) + "\n");
      await rename(temporary, file);
      updated++;
    }
  }
  const report = {
    copied,
    updated,
    files: Object.fromEntries(migrated),
    missing: [...missing],
  };
  await mkdir(path.join(configurationDirectory, "state"), { recursive: true });
  await writeFile(
    path.join(configurationDirectory, "state/avatars-migrated.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const source = process.argv[2];
  if (!source) throw new Error("请提供需要迁移的旧头像目录");
  const root =
    process.argv[3] ||
    path.join(
      homedir(),
      "Library/Application Support/com.shellbrowser.desktop",
    );
  console.log(JSON.stringify(await migrateAvatarFiles(source, root), null, 2));
}
