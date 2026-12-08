import test from "node:test";
import assert from "node:assert/strict";
import { themeColors } from "../src/plugins/feishu/theme-colors.ts";
import { appearance } from "../src/plugins/feishu/appearance.ts";
import {
  normalizeLayout,
  fitLayout,
  migrateLayout,
} from "../src/plugins/feishu/layout.ts";
import { validateManifest } from "../src/plugins/manifest.ts";
import { feishuSettings } from "../src/plugins/feishu/settings.ts";
import { readFileSync } from "node:fs";

test("Feishu pinned avatars fit five columns, wrap, and hard-clip labels", () => {
  const css = readFileSync(
    new URL("../src/plugins/feishu/theme.css", import.meta.url),
    "utf8",
  );
  const listRule = css.match(/\.fs-pinned-list \{([^}]*)\}/)?.[1] ?? "";
  const itemRule = css.match(/\.fs-pinned-person \{([^}]*)\}/)?.[1] ?? "";
  const labelRule = css.match(/\.fs-pinned-copy > span \{([^}]*)\}/)?.[1] ?? "";
  assert.match(listRule, /display: grid/);
  assert.match(listRule, /repeat\(auto-fill, minmax\(48px, 1fr\)\)/);
  assert.match(listRule, /overflow: hidden/);
  assert.match(itemRule, /min-width: 0/);
  assert.match(labelRule, /overflow: hidden/);
  assert.doesNotMatch(labelRule, /text-overflow/);
});

test("Feishu layout keeps saved widths while fitting a narrow window and collapsed panels", () => {
  const layout = normalizeLayout({
    sidebar: { width: 180 },
    groups: { width: 210 },
    contacts: { width: 400 },
  });
  const fitted = fitLayout(layout, 600);
  assert.ok(Object.values(fitted).reduce((a, b) => a + b, 0) <= 404);
  assert.deepEqual(fitLayout(layout, 1440), {
    sidebar: 180,
    groups: 210,
    contacts: 400,
  });
  layout.contacts.collapsed = true;
  assert.equal(fitLayout(layout, 1440).contacts, 400);
  layout.contacts.collapsed = false;
  assert.equal(fitLayout(layout, 1440).contacts, 400);
  assert.deepEqual(normalizeLayout(null), normalizeLayout({}));
  assert.equal(
    normalizeLayout({ contacts: { width: 99999 } }).contacts.width,
    480,
  );
});
test("Feishu contacts stay at least 288px and discard saved collapsed state", () => {
  const layout = normalizeLayout({ contacts: { width: 72, collapsed: true } });
  assert.deepEqual(layout.contacts, { width: 288, collapsed: false });
  for (const available of [400, 600, 1000]) {
    assert.equal(fitLayout(layout, available).contacts, 288);
  }
  layout.contacts.width = 400;
  assert.equal(fitLayout(layout, 600).contacts, 288);
  assert.equal(fitLayout(layout, 1440).contacts, 400);
});
test("Feishu preset themes replace manual colors and preserve light, dark and host modes", () => {
  assert.match(appearance({}), /color-scheme:inherit/);
  assert.equal(
    feishuSettings.some((field) => field.key === "sendMode"),
    false,
  );
  assert.deepEqual(
    themeColors.map((theme) => theme.label),
    ["天际", "晴空", "苍穹", "湖光", "曜石"],
  );
  assert.equal(
    feishuSettings.some((field) =>
      ["accentColor", "colors"].includes(field.key),
    ),
    false,
  );
  assert.deepEqual(
    feishuSettings.find((field) => field.key === "styleTheme")!.options,
    themeColors.map(({ value, label, light, dark }) => ({
      value,
      label,
      swatch: { light, dark },
    })),
  );
  for (const theme of themeColors) {
    const value = appearance({
      styleTheme: theme.value,
      colorMode: "dark",
      accentColor: "#123abc",
      colors: { light: { panel: "#123abc" } },
    });
    assert.match(value, /color-scheme:dark/);
    assert.ok(
      value.includes(
        `--fs-groups:light-dark(${theme.lightGroups}, ${theme.darkGroups})`,
      ),
    );
    assert.ok(
      value.includes(`--fs-sidebar-background-light:${theme.lightSidebar}`),
    );
    assert.ok(
      value.includes(`--fs-sidebar-background-dark:${theme.darkSidebar}`),
    );
    assert.ok(!value.includes("#123abc"));
  }
  assert.equal(appearance({ styleTheme: "red;display:none" }), appearance({}));
  assert.match(appearance({ colorMode: "light" }), /color-scheme:light/);
  assert.doesNotThrow(() =>
    validateManifest({
      apiVersion: 1,
      id: "feishu",
      name: "飞书",
      version: "1",
      entry: "plugin.js",
      settings: feishuSettings,
    }),
  );
});

test("oversized bootstrap widths migrate once without changing other saved sizes", () => {
  const old = {
    sidebar: { width: 212, collapsed: true },
    groups: { width: 190, collapsed: false },
    contacts: { width: 340, collapsed: false },
  };
  const migrated = migrateLayout(old);
  assert.deepEqual(migrated, {
    sidebar: { width: 160, collapsed: true },
    groups: { width: 144, collapsed: false },
    contacts: { width: 288, collapsed: false },
  });
  assert.equal(migrateLayout({ ...old, layoutVersion: 2 }).contacts.width, 340);
  const custom = {
    sidebar: { width: 180 },
    groups: { width: 210 },
    contacts: { width: 400 },
  };
  assert.deepEqual(migrateLayout(custom), normalizeLayout(custom));
});
