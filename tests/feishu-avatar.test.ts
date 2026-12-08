import test from "node:test";
import assert from "node:assert/strict";
import {
  userAvatarText,
  userAvatarSvg,
  renderFeishuAvatar,
  userAvatarColors,
} from "../src/plugins/feishu/avatar.ts";
import {
  validateContacts,
  validateConversation,
} from "../src/chat-messages.ts";
import { escapeHtml, icon } from "../src/plugins/shared.ts";
import type { ThemeContext } from "../src/types.ts";

const sdk = {
  escapeHtml,
  icon,
  avatar: (value: string) => `/avatars/${value}`,
} as ThemeContext["sdk"];

test("personal avatar initials follow the official Chinese, English and Japanese examples", () => {
  assert.deepEqual(userAvatarText("林七七"), { text: "七七", latin: false });
  assert.equal(userAvatarText("吴奇新").text, "奇新");
  assert.equal(userAvatarText("汤立鑫").text, "立鑫");
  assert.deepEqual(userAvatarText("John Smith"), { text: "JS", latin: true });
  assert.equal(userAvatarText(" john   smith ").text, "JS");
  assert.equal(userAvatarText("工藤新一", "ja").text, "工");
  assert.equal(userAvatarText("やまだ太郎").text, "や");
  assert.equal(userAvatarText("Alice").text, "A");
  assert.equal(userAvatarText("我").text, "我");
});

test("default personal avatars use stable gradients and compact typography", () => {
  const chinese = userAvatarSvg("林七七");
  assert.match(chinese, /viewBox="0 0 640 640"/);
  assert.match(chinese, /font-size="224"/);
  assert.match(chinese, /font-weight="500"/);
  assert.match(chinese, /fill="#ffffff"/);
  assert.match(chinese, />七七<\/text>/);
  assert.match(userAvatarSvg("John Smith"), /font-size="244"/);
  assert.ok(userAvatarColors.some((color) => chinese.includes(color)));
  assert.match(chinese, /<linearGradient id="avatar-background"/);
  assert.match(chinese, /fill="url\(#avatar-background\)"/);
  assert.equal(userAvatarSvg("林七七"), chinese);
  assert.ok(
    !userAvatarSvg("<script>alert(1)</script>", "en").includes("<script>"),
  );
});

test("missing avatars remain absent through validation and use initials instead of an unrelated photo", () => {
  const contacts = validateContacts([
    { name: "林七七" },
    { name: "工藤新一", avatarLocale: "ja" },
  ]);
  assert.equal(contacts[0].avatar, undefined);
  assert.equal(contacts[1].avatarLocale, "ja");
  const html = renderFeishuAvatar(sdk, contacts[0]);
  assert.ok(html.includes("data:image/svg+xml"));
  assert.ok(decodeURIComponent(html).includes("七七"));
  assert.ok(!html.includes("self.jpg"));
  assert.ok(
    decodeURIComponent(renderFeishuAvatar(sdk, contacts[1])).includes(">工<"),
  );
  assert.throws(
    () => validateContacts([{ name: "A", avatarLocale: "xx" }]),
    /avatarLocale/,
  );
  assert.equal(
    validateConversation({
      users: [{ id: "a", name: "A" }],
      sessions: [{ id: "a", userId: "a", messages: [] }],
    }).users[0].avatar,
    undefined,
  );
});

test("configured images and self-avatar updates retain their original source and default icons remain icons", () => {
  assert.match(
    renderFeishuAvatar(sdk, { name: "林七七", avatar: "custom.png" }),
    /src="\/avatars\/custom.png"/,
  );
  const self = renderFeishuAvatar(
    sdk,
    { name: "我" },
    "data:image/png;base64,aGVsbG8=",
  );
  assert.match(self, /data-self-avatar/);
  assert.match(self, /src="data:image\/png;base64,aGVsbG8="/);
  const robot = renderFeishuAvatar(sdk, {
    name: "机器人",
    icon: "robot-avatar",
  });
  assert.match(robot, /data-avatar-kind="robot-avatar"/);
  assert.ok(!robot.includes("data:image/svg+xml"));
});

test("one user keeps the same generated avatar in private and group sessions", () => {
  const group = renderFeishuAvatar(sdk, { id: "user-a", name: "Alice" });
  const privateChat = renderFeishuAvatar(sdk, {
    id: "session-a",
    userId: "user-a",
    name: "Alice",
  });
  assert.equal(group, privateChat);
});

test("groups use the colored people artwork and configured group images retain their source", () => {
  const defaultGroup = renderFeishuAvatar(sdk, {
    id: "group-1",
    name: "讨论群",
    icon: "group-avatar",
  });
  assert.match(
    decodeURIComponent(defaultGroup),
    /<circle cx="32" cy="32" r="32"/,
  );
  assert.match(decodeURIComponent(defaultGroup), /fill="#ffffff"/);
  assert.equal(
    renderFeishuAvatar(sdk, {
      id: "group-1",
      name: "讨论群",
      icon: "group-avatar",
    }),
    defaultGroup,
  );
  assert.match(
    renderFeishuAvatar(sdk, { isGroup: true, avatar: "fs-group-3.svg" }),
    /src="\/avatars\/fs-group-3.svg"/,
  );
});
