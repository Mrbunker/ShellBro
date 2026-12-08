import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  symlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { copyPluginAvatars } from "../scripts/plugin-avatars.ts";
import { validateConversation } from "../src/chat-messages.ts";

test("plugin exports copy referenced bundled avatars once and never copy user-local files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "shellbro-plugin-avatars-"));
  const source = path.join(root, "source"),
    output = path.join(root, "output");
  await mkdir(source);
  try {
    await writeFile(path.join(source, "person.png"), "person image");
    await writeFile(path.join(source, "group.svg"), "group image");
    const value = validateConversation({
      users: [
        { id: "person", name: "P", avatar: "plugin:avatars/person.png" },
        { id: "local", name: "L", avatar: "private.png" },
      ],
      sessions: [
        {
          id: "group",
          name: "群",
          isGroup: true,
          avatar: "plugin:avatars/group.svg",
          messages: [],
        },
        { id: "dm", userId: "person", messages: [] },
      ],
    });
    assert.deepEqual(await copyPluginAvatars(value, source, output), [
      "avatars/person.png",
      "avatars/group.svg",
    ]);
    assert.equal(
      await readFile(path.join(output, "avatars/person.png"), "utf8"),
      "person image",
    );
    await assert.rejects(readFile(path.join(output, "avatars/private.png")));
    await assert.rejects(
      copyPluginAvatars(
        validateConversation({
          users: [{ id: "x", name: "X", avatar: "plugin:avatars/missing.png" }],
          sessions: [],
        }),
        source,
        output,
      ),
      /ENOENT/,
    );
    await writeFile(path.join(root, "outside.png"), "private image");
    await symlink(
      path.join(root, "outside.png"),
      path.join(source, "escape.png"),
    );
    await assert.rejects(
      copyPluginAvatars(
        validateConversation({
          users: [{ id: "x", name: "X", avatar: "plugin:avatars/escape.png" }],
          sessions: [],
        }),
        source,
        output,
      ),
      /超出目录/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
