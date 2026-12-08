import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrateAvatarFiles } from "../scripts/migrate-avatars.ts";

test("avatar migration preserves custom self images, rewrites references and is repeatable", async () => {
  const temporary = await mkdtemp(
    path.join(tmpdir(), "shellbro-avatar-migration-"),
  );
  const source = path.join(temporary, "source");
  const config = path.join(temporary, "config");
  await mkdir(source);
  await mkdir(path.join(config, "avatars"), { recursive: true });
  await mkdir(path.join(config, "themes/wechat"), { recursive: true });
  try {
    await writeFile(path.join(source, "self.jpg"), "old self");
    await writeFile(path.join(source, "photo.jpg"), "contact photo");
    await writeFile(path.join(config, "avatars/self.jpg"), "user custom self");
    const external = path.join(temporary, "outside.png");
    await writeFile(external, "external avatar");
    const original = JSON.stringify({
      contacts: [
        { name: "A", avatar: "avatars/self.jpg" },
        { name: "B", avatar: "photo.jpg" },
        { name: "C", avatar: external },
        { name: "D", avatar: "https://example.com/avatar.png" },
        { name: "E", avatar: "missing.jpg" },
      ],
      messages: [],
    });
    const file = path.join(config, "themes/wechat/messages.json");
    const draft = path.join(config, "themes/wechat/messages.draft.txt");
    await writeFile(file, original);
    await writeFile(draft, "{ unfinished");
    const report = await migrateAvatarFiles(source, config);
    assert.equal(report.copied, 3);
    assert.equal(report.updated, 1);
    assert.deepEqual(report.missing, ["missing.jpg"]);
    assert.equal(
      await readFile(path.join(config, "avatars/self.jpg"), "utf8"),
      "user custom self",
    );
    const data = JSON.parse(await readFile(file, "utf8"));
    assert.match(data.contacts[0].avatar, /^self-imported-/);
    assert.equal(data.contacts[1].avatar, "photo.jpg");
    assert.equal(data.contacts[2].avatar, "outside.png");
    assert.equal(data.contacts[3].avatar, "https://example.com/avatar.png");
    assert.equal(await readFile(draft, "utf8"), "{ unfinished");
    const backups = await readdir(
      path.join(config, "state/legacy-backup/avatar-migration"),
    );
    assert.equal(
      await readFile(
        path.join(
          config,
          "state/legacy-backup/avatar-migration",
          backups[0],
          "themes/wechat/messages.json",
        ),
        "utf8",
      ),
      original,
    );
    const repeated = await migrateAvatarFiles(source, config);
    assert.equal(repeated.copied, 0);
    assert.equal(repeated.updated, 0);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
