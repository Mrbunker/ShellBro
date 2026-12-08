import test from "node:test";
import assert from "node:assert/strict";
import { build } from "vite";
import type { ThemeContext, ThemeDefinition } from "../src/types.ts";
import {
  validateConversation,
  selectConversation,
  activeMessages,
  sessionViews,
} from "../src/chat-messages.ts";
import { escapeHtml, icon } from "../src/plugins/shared.ts";
import { renderFeishuAvatar } from "../src/plugins/feishu/avatar.ts";

const sdk: ThemeContext["sdk"] = {
  escapeHtml,
  icon,
  addressForm: () => "<form></form>",
  settingsButton: () => "<button>设置</button>",
  bookmarksButton: () => "<button>收藏夹</button>",
  browserMenuButton: () => "<button>浏览器菜单</button>",
  asset: (path) => `/${path}`,
  avatar: (source) => `/avatars/${source}`,
  minutesAgo: (minutes) => -minutes,
  timeMarkup: (timestamp) => `<time>${timestamp}</time>`,
  refreshTimes: () => {},
};
async function compileTheme(id: string): Promise<ThemeDefinition> {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      write: false,
      target: "es2022",
      lib: {
        entry: new URL(`../src/plugins/${id}/plugin.ts`, import.meta.url)
          .pathname,
        formats: ["es"],
      },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!("output" in bundle)) throw new Error("Unexpected watcher");
  const entry = bundle.output.find(
    (file) => file.type === "chunk" && file.isEntry,
  );
  if (!entry || entry.type !== "chunk") throw new Error("Missing theme entry");
  return (
    await import(
      `data:text/javascript;base64,${Buffer.from(entry.code).toString("base64")}`
    )
  ).default;
}

function context(id: string, value: unknown): ThemeContext {
  const conversation = validateConversation(value);
  return {
    themeId: id,
    sdk,
    settings: {},
    avatar: "self-custom.jpg",
    ...conversation,
    contacts: sessionViews(conversation),
    sessions: sessionViews(conversation),
    messages: activeMessages(conversation),
  };
}

test("Feishu badges depend only on isBot; previews never create extra call or read content", async () => {
  const theme = await compileTheme("feishu");
  for (const isBot of [undefined, false, true]) {
    const ctx = context("feishu", {
      contacts: [
        {
          id: "assistant",
          name: "自定义人物",
          icon: "robot-avatar",
          isBot,
          preview: "通话结束：1小时0分13秒",
          active: true,
        },
      ],
      messages: [
        { direction: "outgoing", text: "只有这条消息", minutesAgo: 1 },
      ],
    });
    const shell = theme.renderShell(ctx);
    assert.equal(shell.includes('class="fs-bot-badge"'), isBot === true);
    assert.doesNotMatch(shell, /fs-official-badge/);
    const messages = theme.renderStart(ctx);
    assert.match(messages, /只有这条消息/);
    assert.doesNotMatch(messages, /fs-call-summary|fs-read|1小时0分13秒/);
  }
  const legacyAvatar = renderFeishuAvatar(sdk, {
    id: "minutes",
    name: "任何名称",
    icon: "document",
  });
  assert.match(legacyAvatar, /data-avatar-kind="document"/);
  assert.doesNotMatch(legacyAvatar, /minutes-avatar/);
});

test("both themes render every selected contact's JSON data without leaking bundled people", async () => {
  const themes = await Promise.all([
    compileTheme("wechat"),
    compileTheme("feishu"),
  ]);
  const conversation = validateConversation({
    contacts: [
      {
        id: "first",
        name: "自定义甲",
        avatar: "first.jpg",
        active: true,
        pinned: true,
        messages: [{ direction: "incoming", text: "甲的消息", minutesAgo: 2 }],
      },
      {
        id: "second",
        name: "自定义乙",
        avatar: "second.jpg",
        messages: [{ direction: "incoming", text: "乙的消息", minutesAgo: 1 }],
      },
    ],
    messages: [],
  });
  for (const theme of themes) {
    assert.ok(!("defaultAvatar" in theme));
    assert.ok(
      theme.defaultContacts?.every(
        (contact) => !contact.avatar && !contact.icon,
      ),
    );
    for (const [id, text, other] of [
      ["first", "甲的消息", "乙的消息"],
      ["second", "乙的消息", "甲的消息"],
    ]) {
      const ctx = context(theme.id, selectConversation(conversation, id));
      const shell = theme.renderShell(ctx);
      assert.match(shell, /自定义甲/);
      assert.match(shell, /自定义乙/);
      if (theme.id === "feishu") {
        assert.equal((shell.match(/data-contact-id="first"/g) || []).length, 2);
        assert.equal(
          (shell.match(/data-contact-id="second"/g) || []).length,
          1,
        );
        const selectedFirst =
          shell.match(
            /data-contact-id="first"[^>]*aria-pressed="(true|false)"/g,
          ) || [];
        assert.ok(
          selectedFirst.every((markup) =>
            markup.includes(`aria-pressed="${id === "first"}"`),
          ),
        );
      }
      assert.doesNotMatch(shell, /苏小波|吴奇新|汤立鑫|tlx/);
      const messages = theme.renderStart(ctx);
      assert.ok(messages.includes(text));
      assert.ok(!messages.includes(other));
      assert.ok(messages.includes(`${id}.jpg`));
    }
    const empty = context(theme.id, { contacts: [], messages: [] });
    assert.doesNotMatch(theme.renderShell(empty), /苏小波|su-xiaobo/);
    assert.doesNotMatch(theme.renderStart(empty), /苏小波|su-xiaobo/);
  }
});

test("Feishu group messages resolve senders by user id and preserve alignment options", async () => {
  const theme = await compileTheme("feishu");
  const value = {
    contacts: [
      {
        id: "group",
        name: "群聊",
        isGroup: true,
        icon: "group-avatar",
        active: true,
        members: [
          { id: "z", name: "z <成员>", avatar: "z.png" },
          { id: "de", name: "De", avatar: "de.png" },
        ],
        messages: [
          {
            direction: "incoming",
            senderId: "z",
            text: "第一位",
            minutesAgo: 4,
          },
          {
            direction: "incoming",
            senderId: "de",
            text: "第二位",
            minutesAgo: 3,
          },
          {
            direction: "incoming",
            senderId: "person",
            text: "已有联系人",
            minutesAgo: 2,
          },
          {
            direction: "incoming",
            senderId: "unknown",
            text: "未知成员",
            minutesAgo: 1,
          },
          {
            direction: "outgoing",
            senderId: "de",
            text: "我发的",
            minutesAgo: 0,
          },
        ],
      },
      { id: "person", name: "联系人", avatar: "person.png" },
    ],
  };
  for (const alignment of ["left", "right"]) {
    const ctx = context("feishu", value);
    ctx.settings.conversationAlignment = alignment;
    const html = theme.renderStart(ctx);
    assert.match(html, /data-group-chat="true"/);
    assert.ok(html.includes(`data-message-alignment="${alignment}"`));
    assert.match(html, /class="fs-sender-name">z &lt;成员&gt;<\/div>/);
    assert.match(html, /src="\/avatars\/z.png"/);
    assert.match(html, /src="\/avatars\/de.png"/);
    assert.match(html, /src="\/avatars\/person.png"/);
    assert.match(html, /class="fs-sender-name">unknown<\/div>/);
    assert.match(
      html,
      /class="fs-message outgoing" data-sender-id="de"><img[^>]*data-self-avatar[^>]*src="self-custom.jpg"/,
    );
    assert.equal((html.match(/fs-sender-name/g) || []).length, 4);
    assert.doesNotMatch(html, /data-avatar-kind="group-avatar"/);
  }
  const personal = theme.renderStart(
    context("feishu", {
      contacts: [
        { name: "私聊", messages: [{ direction: "incoming", text: "你好" }] },
      ],
    }),
  );
  assert.doesNotMatch(personal, /fs-sender-name|fs-message-content/);
  const empty = theme.renderStart(
    context("feishu", {
      contacts: [{ name: "空群", isGroup: true, messages: [] }],
    }),
  );
  assert.match(empty, /不支持的消息/);
  assert.doesNotMatch(empty, /fs-sender-name/);
});

test("both themes render group senders from shared users, with private and self avatars kept separate", async () => {
  for (const id of ["wechat", "feishu"]) {
    const theme = await compileTheme(id);
    const value = {
      users: [
        { id: "a", name: "Alice <用户>", avatar: "alice.png" },
        { id: "b", name: "Bob", avatar: "bob.png" },
      ],
      sessions: [
        {
          id: "group",
          name: "多人群",
          isGroup: true,
          avatar: "group.png",
          active: true,
          messages: [
            {
              direction: "incoming",
              senderId: "a",
              text: "第一位",
              minutesAgo: 3,
            },
            {
              direction: "incoming",
              senderId: "b",
              text: "第二位",
              minutesAgo: 2,
            },
            { direction: "outgoing", text: "自己", minutesAgo: 1 },
          ],
        },
        {
          id: "dm",
          userId: "a",
          messages: [{ direction: "incoming", text: "私聊", minutesAgo: 1 }],
        },
      ],
    };
    const html = theme.renderStart(context(id, value));
    assert.match(html, /src="\/avatars\/alice.png"/);
    assert.match(html, /src="\/avatars\/bob.png"/);
    assert.match(html, /Alice &lt;用户&gt;/);
    assert.match(html, /data-self-avatar/);
    assert.equal(
      (html.match(/class="(?:wc|fs)-sender-name"/g) || []).length,
      2,
    );
    assert.doesNotMatch(html, /src="\/avatars\/group.png"/);
    const privateHtml = theme.renderStart(
      context(id, selectConversation(validateConversation(value), "dm")),
    );
    assert.match(privateHtml, /src="\/avatars\/alice.png"/);
    assert.doesNotMatch(privateHtml, /sender-name/);
  }
});
