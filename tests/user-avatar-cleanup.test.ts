import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  access,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { refreshUserAvatars } from "../scripts/refresh-user-avatars.ts";

test("group replacement updates references and cleanup keeps used avatars and live migration markers", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "shellbro-avatars-"));
  const root = path.join(directory, "config");
  const archive = path.join(directory, "archive");
  try {
    for (const name of ["avatars", "themes/feishu", "state/legacy-backup"])
      await mkdir(path.join(root, name), { recursive: true });
    const sessions = [
      {
        id: "g1",
        name: "图片群",
        avatar: "group.jpg",
        isGroup: true,
        messages: [],
      },
      { id: "g2", name: "图标群", icon: "group", isGroup: true, messages: [] },
      { id: "p1", name: "个人", userId: "p1", messages: [] },
    ];
    await writeFile(
      path.join(root, "themes/feishu/messages.json"),
      JSON.stringify({
        users: [{ id: "p1", name: "个人", avatar: "person.jpg" }],
        sessions,
      }),
    );
    for (const name of ["person.jpg", "unused.jpg", "self.jpg"])
      await writeFile(path.join(root, "avatars", name), name);
    await writeFile(
      path.join(root, "state/local-storage-migrated.json"),
      '{"version":1}',
    );
    await writeFile(path.join(root, "state/avatars-migrated.json"), "{}");
    await writeFile(path.join(root, "state/legacy-backup/old.json"), "{}");
    const report = await refreshUserAvatars(root, archive);
    const updated = JSON.parse(
      await readFile(path.join(root, "themes/feishu/messages.json"), "utf8"),
    );
    for (const contact of updated.sessions.slice(0, 2)) {
      assert.match(contact.avatar, /^fs-group-[1-4]\.svg$/);
      assert.equal(contact.isGroup, true);
      assert.equal(contact.icon, undefined);
    }
    assert.equal(
      updated.users.find((user: { id: string }) => user.id === "p1").avatar,
      "person.jpg",
    );
    assert.equal(report.groupAvatars.length, 4);
    for (const name of report.groupAvatars)
      assert.match(
        await readFile(path.join(root, "avatars", name), "utf8"),
        /<circle.*fill="#[\da-f]{6}"/,
      );
    assert.deepEqual(report.unused, ["unused.jpg"]);
    await access(path.join(root, "avatars/person.jpg"));
    await access(path.join(root, "avatars/self.jpg"));
    await access(path.join(root, "state/local-storage-migrated.json"));
    await access(path.join(root, "state/avatar-renames.json"));
    await assert.rejects(access(path.join(root, "state/legacy-backup")));
    await access(path.join(archive, "state/legacy-backup/old.json"));
    await access(path.join(archive, "avatars/unused.jpg"));
    const repeated = await refreshUserAvatars(
      root,
      path.join(directory, "second-archive"),
    );
    assert.equal(repeated.updated, 0);
    assert.deepEqual(repeated.archived, []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
