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
import { createThemeContext } from "../src/plugins/sdk.ts";
import { DEFAULT_SELF_AVATAR } from "../src/self-avatar.ts";
import { createStorage } from "./storage.ts";
import { BACKGROUND_REFRESH_INTERVAL } from "../src/host/background-refresh.ts";
import {
  mountContactRefresh,
  timedContacts,
} from "../src/plugins/contact-order.ts";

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
      users: [],
      sessions: [
        {
          id: "assistant",
          name: "自定义人物",
          icon: "robot-avatar",
          isBot,
          preview: "通话结束：1小时0分13秒",
          active: true,
          messages: [
            { direction: "outgoing", text: "只有这条消息", minutesAgo: 1 },
          ],
        },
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

test("Feishu group sidebar includes the complete optional groups with official icons", async () => {
  const theme = await compileTheme("feishu");
  const shell = theme.renderShell(
    context("feishu", { users: [], sessions: [] }),
  );
  for (const [iconName, label] of [
    ["robot-filter", "机器人"],
    ["helpdesk", "服务台"],
    ["topic-group", "话题群"],
  ]) {
    const labelAt = shell.indexOf(`aria-label="${label}"`);
    const iconAt = shell.indexOf(`data-feishu-icon="${iconName}"`, labelAt);
    assert.ok(labelAt >= 0, `missing ${label} group`);
    assert.ok(iconAt > labelAt, `missing official ${label} icon`);
  }
  assert.equal((shell.match(/class="fs-group /g) || []).length, 14);
});

test("both themes render the shared solid gray default self avatar", async () => {
  const themes = await Promise.all([
    compileTheme("wechat"),
    compileTheme("feishu"),
  ]);
  for (const theme of themes) {
    const ctx = context(theme.id, { users: [], sessions: [] });
    ctx.avatar = DEFAULT_SELF_AVATAR;
    const shell = theme.renderShell(ctx);
    assert.match(shell, /data-self-avatar/);
    assert.ok(shell.includes(DEFAULT_SELF_AVATAR));
  }
});

test("both themes render every selected contact's JSON data without leaking bundled people", async () => {
  const themes = await Promise.all([
    compileTheme("wechat"),
    compileTheme("feishu"),
  ]);
  const conversation = validateConversation({
    users: [],
    sessions: [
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
  });
  for (const theme of themes) {
    assert.ok(!("defaultAvatar" in theme));
    assert.ok(theme.defaultConversation);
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
    const empty = context(theme.id, { users: [], sessions: [] });
    assert.doesNotMatch(theme.renderShell(empty), /苏小波|su-xiaobo/);
    assert.doesNotMatch(theme.renderStart(empty), /苏小波|su-xiaobo/);
  }
});

test("both themes keep the full conversation list in time order regardless of pinned state", async () => {
  const themes = await Promise.all([
    compileTheme("wechat"),
    compileTheme("feishu"),
  ]);
  const value = {
    users: [],
    sessions: [
      {
        id: "pinned-old",
        name: "置顶但较旧",
        pinned: true,
        active: true,
        minutesAgo: 20,
        messages: [],
      },
      {
        id: "new",
        name: "最新",
        minutesAgo: 1,
        messages: [],
      },
      {
        id: "same-first",
        name: "同时间甲",
        minutesAgo: 5,
        messages: [],
      },
      {
        id: "same-second",
        name: "同时间乙",
        pinned: true,
        minutesAgo: 5,
        messages: [],
      },
    ],
  };
  for (const theme of themes) {
    const shell = theme.renderShell(context(theme.id, value));
    const list =
      theme.id === "feishu"
        ? shell.match(/<div class="fs-contact-list">([\s\S]*?)<\/aside>/)?.[1]
        : shell.match(
            /<div class="wc-contact-list">([\s\S]*?)<\/div>\s*<\/aside>/,
          )?.[1];
    assert.ok(list, `${theme.id} should render a full conversation list`);
    const positions = ["new", "same-first", "same-second", "pinned-old"].map(
      (id) => list.indexOf(`data-contact-id="${id}"`),
    );
    assert.ok(positions.every((position) => position >= 0));
    assert.deepEqual(
      positions,
      [...positions].sort((a, b) => a - b),
    );
  }
});

test("conversation refresh changes timestamps and sort order only in the background", (t) => {
  const now = 1_800_000_000_000;
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now });
  let focused = true;
  let resizing = false;
  const previousDocument = globalThis.document;
  const document = {
    hidden: false,
    hasFocus: () => focused,
    body: { classList: { contains: () => resizing } },
  } as unknown as Document;
  globalThis.document = document;
  const root = { ownerDocument: document } as HTMLElement;
  const controller = new AbortController();
  const initial = context("wechat", {
    users: [],
    sessions: [
      { id: "a", name: "甲", minutesAgo: 0, pinned: true, active: true },
      { id: "b", name: "乙", minutesAgo: 0 },
    ],
  });
  const renders: ReturnType<typeof timedContacts>[] = [];
  const cleanup = mountContactRefresh(
    {
      root,
      context: initial,
      signal: controller.signal,
      scheduleBounds() {},
      onSettingsChange() {},
    },
    (root, value) => renders.push(timedContacts(value, root)),
  );
  try {
    t.mock.timers.tick(BACKGROUND_REFRESH_INTERVAL);
    assert.equal(renders.length, 0);
    focused = false;
    resizing = true;
    t.mock.timers.tick(BACKGROUND_REFRESH_INTERVAL);
    assert.equal(renders.length, 0);
    resizing = false;
    t.mock.timers.tick(BACKGROUND_REFRESH_INTERVAL);
    assert.deepEqual(
      renders[0].map(({ id }) => id),
      ["b", "a"],
    );
    assert.deepEqual(
      renders[0].map(({ timestamp }) => timestamp),
      [Date.now(), Date.now() - 60_000],
    );
    assert.equal(renders[0][1].pinned, true);
    assert.equal(renders[0][1].active, true);
    assert.deepEqual(
      initial.contacts.map(({ minutesAgo }) => minutesAgo),
      [0, 0],
    );
    assert.deepEqual(timedContacts(initial, root), renders[0]);

    t.mock.timers.tick(BACKGROUND_REFRESH_INTERVAL);
    assert.deepEqual(
      renders[1].map(({ id }) => id),
      ["a", "b"],
    );
    controller.abort();
    t.mock.timers.tick(BACKGROUND_REFRESH_INTERVAL);
    assert.equal(renders.length, 2);
  } finally {
    cleanup();
    globalThis.document = previousDocument;
  }
});

test("Feishu group messages resolve senders by user id and preserve alignment options", async () => {
  const theme = await compileTheme("feishu");
  const value = {
    users: [
      { id: "z", name: "z <成员>", avatar: "z.png" },
      { id: "de", name: "De", avatar: "de.png" },
      { id: "person", name: "联系人", avatar: "person.png" },
    ],
    sessions: [
      {
        id: "group",
        name: "群聊",
        isGroup: true,
        icon: "group-avatar",
        active: true,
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
      { id: "person", name: "联系人", userId: "person", messages: [] },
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
      users: [{ id: "person", name: "私聊" }],
      sessions: [
        {
          name: "私聊",
          userId: "person",
          messages: [{ direction: "incoming", text: "你好" }],
        },
      ],
    }),
  );
  assert.doesNotMatch(personal, /fs-sender-name|fs-message-content/);
  const empty = theme.renderStart(
    context("feishu", {
      users: [],
      sessions: [{ name: "空群", isGroup: true, messages: [] }],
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

test("both themes initialize from the complete user-authored default example", async () => {
  const original = globalThis.localStorage;
  globalThis.localStorage = createStorage();
  try {
    for (const id of ["wechat", "feishu"]) {
      const theme = await compileTheme(id);
      const ctx = createThemeContext(theme);
      const defaults = validateConversation(theme.defaultConversation);
      assert.deepEqual(ctx.users, defaults.users);
      assert.deepEqual(ctx.sessions, sessionViews(defaults));
      assert.deepEqual(ctx.messages, activeMessages(defaults));
      for (const session of defaults.sessions) {
        const selected = selectConversation(defaults, session.id);
        const html = theme.renderStart(context(id, selected));
        for (const message of session.messages ?? [])
          assert.ok(html.includes(escapeHtml(message.text)));
      }
    }
  } finally {
    globalThis.localStorage = original;
  }
});
