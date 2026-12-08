import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { organizeUserConfiguration } from "../scripts/organize-user-config.ts";

test("configuration cleanup moves legacy messages into the original chat and renames image references", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "shellbro-config-cleanup-"));
  await mkdir(path.join(root, "avatars"));
  await mkdir(path.join(root, "themes/wechat"), { recursive: true });
  try {
    for (const [name, contents] of Object.entries({
      "self.jpg": "custom self",
      "group-one.jpg": "group",
      "colleague.jpg": "person",
      "service.svg": "service",
    }))
      await writeFile(path.join(root, "avatars", name), contents);
    const file = path.join(root, "themes/wechat/messages.json");
    await writeFile(
      file,
      JSON.stringify({
        contacts: [
          {
            id: "a",
            name: "A",
            active: true,
            avatar: path.join(root, "avatars/group-one.jpg"),
          },
          {
            id: "b",
            name: "B",
            avatar: "colleague.jpg",
            isGroup: true,
            members: [
              { id: "member-b", name: "成员 B", avatar: "colleague.jpg" },
            ],
            messages: [
              { direction: "incoming", text: "B 的消息", minutesAgo: 2 },
            ],
          },
          { id: "c", name: "C", icon: "service", messages: [] },
        ],
        messages: [
          { direction: "outgoing", text: "A 的旧消息", minutesAgo: 1 },
        ],
      }),
    );
    const report = await organizeUserConfiguration(root);
    assert.equal(report.renamed, 3);
    const data = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(Object.keys(data), ["users", "sessions"]);
    assert.equal(data.sessions[0].messages[0].text, "A 的旧消息");
    assert.equal(data.sessions[1].messages[0].text, "B 的消息");
    assert.equal(data.sessions[0].avatar, "wx-group-1.jpg");
    assert.equal(data.sessions[1].avatar, "wx-user-2.jpg");
    assert.equal(
      data.users.find((user: { id: string }) => user.id === "member-b").avatar,
      "wx-user-2.jpg",
    );
    assert.equal(data.sessions[2].avatar, "wx-service.svg");
    assert.ok(!("icon" in data.sessions[2]));
    assert.equal(
      await readFile(path.join(root, "avatars/self.jpg"), "utf8"),
      "custom self",
    );
    assert.equal(
      await readFile(path.join(root, "avatars/wx-group-1.jpg"), "utf8"),
      "group",
    );
    await assert.rejects(
      readFile(path.join(root, "avatars/group-one.jpg")),
      /ENOENT/,
    );
    const again = await organizeUserConfiguration(root);
    assert.equal(again.updated, 0);
    assert.equal(again.renamed, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("conflicting avatar destinations are rejected before changing any files", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "shellbro-config-conflict-"));
  await mkdir(path.join(root, "avatars"));
  try {
    await writeFile(path.join(root, "avatars/group-one.jpg"), "original");
    await writeFile(path.join(root, "avatars/wx-group-1.jpg"), "different");
    await assert.rejects(organizeUserConfiguration(root), /内容不同/);
    assert.equal(
      await readFile(path.join(root, "avatars/group-one.jpg"), "utf8"),
      "original",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
