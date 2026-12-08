import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "./storage.ts";
import {
  messageRules,
  messageRulePrompt,
} from "../src/settings/message-rules.ts";
import {
  validateConversation,
  activeMessages,
  saveConversation,
  getConversation,
} from "../src/chat-messages.ts";

test("removed unread and muted fields are ignored and absent from prompts", () => {
  const conversation = validateConversation({
    users: [],
    sessions: [{ name: "会话", unread: true, muted: true, messages: [] }],
  });
  assert.ok(!("unread" in conversation.sessions[0]));
  assert.ok(!("muted" in conversation.sessions[0]));
  for (const theme of ["wechat", "feishu"]) {
    assert.doesNotMatch(messageRules(theme), /\bunread\b|\bmuted\b/);
    assert.doesNotMatch(messageRulePrompt(theme), /\bunread\b|\bmuted\b/);
  }
});

test("both message prompts require and demonstrate named group previews", () => {
  for (const theme of ["wechat", "feishu"]) {
    const prompt = messageRulePrompt(theme);
    for (const rule of [messageRules(theme), prompt]) {
      assert.match(rule, /群聊 preview 必须是「人名：消息」/);
      assert.match(rule, /outgoing 用「我」/);
    }
    const example = validateConversation(
      JSON.parse(prompt.slice(prompt.indexOf("\n{") + 1)),
    );
    const group = example.sessions.find((session) => session.isGroup)!;
    const last = group.messages!.at(-1)!;
    const sender = example.users.find((user) => user.id === last.senderId)!;
    assert.equal(group.preview, `${sender.name}：${last.text}`);
  }
});

test("Feishu prompt provides valid pinned and bot fields without invented avatars", () => {
  const prompt = messageRulePrompt("feishu");
  const example = JSON.parse(prompt.slice(prompt.indexOf("\n{") + 1));
  assert.ok(!("messages" in example));
  const conversation = validateConversation(example);
  assert.equal(conversation.sessions[0].pinned, true);
  assert.equal(conversation.sessions[0].isBot, false);
  assert.equal(conversation.sessions[0].avatar, undefined);
  assert.equal(conversation.sessions[1].isBot, true);
  assert.equal(conversation.sessions[1].icon, "robot-avatar");
  assert.equal(conversation.sessions[2].isGroup, true);
  assert.equal(
    conversation.sessions[2].messages![0].senderId,
    conversation.users.find((user) => user.id === "user-z")!.id,
  );
  assert.match(prompt, /senderId/);
  assert.match(prompt, /users/);
  assert.ok(activeMessages(conversation).length >= 12);
  const active = conversation.sessions.find((contact) => contact.active)!;
  const last = activeMessages(conversation).at(-1)!;
  assert.equal(active.preview, last.text);
  assert.equal(active.minutesAgo, last.minutesAgo);
  assert.ok(
    messageRulePrompt("feishu", {
      users: [{ id: "colleague", name: "同事", avatar: "colleague.jpg" }],
      sessions: [],
    }).includes('"colleague.jpg"'),
  );
  assert.match(messageRules("feishu"), /渐变文字头像/);
  assert.match(prompt, /严格按 minutesAgo 从小到大排列/);
  assert.match(prompt, /完整列表中的位置仍只由 minutesAgo 决定/);
  assert.doesNotMatch(prompt, /随机|换序/);
  assert.match(prompt, /不要使用占位 URL/);
  assert.ok(!messageRules("wechat").includes("上方置顶区"));
});

test("pinned and bot booleans survive saving independently of an image or icon", () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = createStorage();
  try {
    const key = "shell-browser.plugin.feishu.messages";
    const value = {
      users: [],
      sessions: [
        {
          id: "image-bot",
          name: "助手",
          pinned: true,
          isBot: true,
          avatar: "https://example.com/avatar.png",
          messages: [],
        },
        {
          id: "icon-human",
          name: "小林",
          pinned: false,
          isBot: false,
          icon: "robot-avatar",
          messages: [],
        },
      ],
    };
    saveConversation(value, key);
    const saved = getConversation(key);
    assert.equal(saved.sessions[0].isBot, true);
    assert.equal(saved.sessions[0].pinned, true);
    assert.equal(saved.sessions[1].isBot, false);
    assert.throws(
      () =>
        saveConversation(
          { ...value, sessions: [{ name: "助手", isBot: "false" }] },
          key,
        ),
      /isBot 必须是 true 或 false/,
    );
    assert.deepEqual(getConversation(key), saved);
    assert.equal(
      validateConversation({
        users: [],
        sessions: [{ name: "配置", icon: "robot-avatar", messages: [] }],
      }).sessions[0].isBot,
      undefined,
    );
  } finally {
    globalThis.localStorage = original;
  }
});
