import { copyFile, mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import type { Conversation } from "../src/types.ts";
import { parseAvatarSource } from "../src/avatar-source.ts";

export async function copyPluginAvatars(
  conversation: Conversation,
  sourceDirectory: string,
  outputDirectory: string,
) {
  const resources = [
    ...new Set(
      [...conversation.users, ...conversation.sessions].flatMap((person) => {
        if (!person.avatar) return [];
        const source = parseAvatarSource(person.avatar);
        return source.kind === "plugin"
          ? [source.value.slice("plugin:".length)]
          : [];
      }),
    ),
  ];
  if (!resources.length) return [];
  const sourceRoot = await realpath(sourceDirectory);
  for (const resource of resources) {
    const file = await realpath(
      path.join(sourceRoot, resource.slice("avatars/".length)),
    );
    if (!file.startsWith(sourceRoot + path.sep))
      throw new Error(`头像资源超出目录：${resource}`);
    const target = path.join(outputDirectory, resource);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(file, target);
  }
  return resources;
}
