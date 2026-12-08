import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "./storage.ts";
import {
  initializeConfiguration,
  configurationStorage,
  flushConfiguration,
  reloadConfiguration,
  messageConfigurationPath,
} from "../src/config-store.ts";

test("native configuration migrates once, persists in order, reloads external edits and reports failed writes", async () => {
  const globals = ["window", "isTauri", "localStorage", "StorageEvent"];
  const previous = new Map(
    globals.map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  const events = new EventTarget();
  const local = createStorage();
  local.setItem("shell-browser.theme", "wechat");
  local.setItem("shell-browser.timeline", "123");
  const disk: Record<string, string> = { "shell-browser.theme": "feishu" };
  const commands: string[] = [];
  let rejectWrite = false;
  const invoke = async (
    command: string,
    args: {
      key?: string;
      value?: string | null;
      legacy?: Record<string, string>;
    },
  ) => {
    commands.push(command);
    if (command === "plugin:event|listen") return 1;
    if (command === "migrate_configuration") {
      assert.deepEqual(args.legacy, { "shell-browser.theme": "wechat" });
      return {
        directory:
          "/Users/test/Library/Application Support/com.shellbrowser.desktop",
        values: { ...disk },
      };
    }
    if (command === "load_configuration")
      return {
        directory:
          "/Users/test/Library/Application Support/com.shellbrowser.desktop",
        values: { ...disk },
      };
    if (command === "save_configuration") {
      if (rejectWrite) throw new Error("disk full");
      if (args.value === null) delete disk[args.key!];
      else disk[args.key!] = args.value!;
      return;
    }
    throw new Error(`Unexpected command: ${command}`);
  };
  class MockStorageEvent extends Event {
    key: string;
    constructor(name: string, options: { key: string }) {
      super(name);
      this.key = options.key;
    }
  }
  Object.assign(events, {
    __TAURI_INTERNALS__: { invoke, transformCallback: () => 1 },
  });
  for (const [name, value] of Object.entries({
    window: events,
    isTauri: true,
    localStorage: local,
    StorageEvent: MockStorageEvent,
  })) {
    Object.defineProperty(globalThis, name, {
      value,
      writable: true,
      configurable: true,
    });
  }
  try {
    await initializeConfiguration();
    await initializeConfiguration();
    assert.equal(
      commands.filter((command) => command === "migrate_configuration").length,
      1,
    );
    assert.equal(configurationStorage.getItem("shell-browser.theme"), "feishu");
    configurationStorage.setItem("shell-browser.theme", "wechat");
    configurationStorage.setItem("shell-browser.theme", "minimal");
    await flushConfiguration();
    assert.equal(disk["shell-browser.theme"], "minimal");
    assert.equal(local.getItem("shell-browser.theme"), "wechat");
    assert.equal(
      messageConfigurationPath("feishu"),
      "/Users/test/Library/Application Support/com.shellbrowser.desktop/themes/feishu/messages.json",
    );
    const changed: string[] = [];
    events.addEventListener("storage", (event) =>
      changed.push((event as unknown as MockStorageEvent).key),
    );
    disk["shell-browser.theme"] = "feishu";
    await reloadConfiguration();
    assert.equal(configurationStorage.getItem("shell-browser.theme"), "feishu");
    assert.deepEqual(changed, ["shell-browser.theme"]);
    // Rust serializes object keys in a different order from the layout renderer.
    // This must not trigger a shell rebuild or another save on every mount.
    const layoutKey = "shell-browser.plugin.feishu.layout";
    configurationStorage.setItem(
      layoutKey,
      '{"sidebar":{"width":160,"collapsed":false},"layoutVersion":2}',
    );
    await flushConfiguration();
    const saveCount = commands.filter(
      (command) => command === "save_configuration",
    ).length;
    disk[layoutKey] =
      '{"layoutVersion":2,"sidebar":{"collapsed":false,"width":160}}';
    await reloadConfiguration();
    assert.deepEqual(changed, ["shell-browser.theme"]);
    configurationStorage.setItem(
      layoutKey,
      '{"sidebar":{"width":160,"collapsed":false},"layoutVersion":2}',
    );
    await flushConfiguration();
    assert.equal(
      commands.filter((command) => command === "save_configuration").length,
      saveCount,
    );
    disk[layoutKey] =
      '{"layoutVersion":2,"sidebar":{"collapsed":false,"width":200}}';
    await reloadConfiguration();
    assert.deepEqual(changed, ["shell-browser.theme", layoutKey]);

    disk["shell-browser.wechat.messages"] =
      '{"contacts":[],"messages":[{"text":"bad"}]}';
    await assert.rejects(reloadConfiguration(), /消息配置无效/);
    assert.equal(
      configurationStorage.getItem("shell-browser.wechat.messages"),
      null,
    );
    delete disk["shell-browser.wechat.messages"];
    rejectWrite = true;
    configurationStorage.setItem("shell-browser.appearance", "dark");
    await assert.rejects(flushConfiguration(), /disk full/);
    assert.equal(
      configurationStorage.getItem("shell-browser.appearance"),
      null,
    );
    const appearance = "shell-browser.appearance";
    disk[appearance] = "system";
    await reloadConfiguration();
    configurationStorage.setItem(appearance, "dark");
    configurationStorage.setItem(appearance, "light");
    await assert.rejects(flushConfiguration(), /disk full/);
    assert.equal(configurationStorage.getItem(appearance), "system");
    assert.equal(disk[appearance], "system");
    rejectWrite = false;
    configurationStorage.setItem(appearance, "dark");
    await flushConfiguration();
    assert.equal(disk[appearance], "dark");
    rejectWrite = true;
    configurationStorage.removeItem(appearance);
    configurationStorage.setItem(appearance, "light");
    await assert.rejects(flushConfiguration(), /disk full/);
    assert.equal(configurationStorage.getItem(appearance), "dark");
    rejectWrite = false;
    configurationStorage.setItem(appearance, "light");
    await flushConfiguration();
    assert.equal(disk["shell-browser.appearance"], "light");
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
