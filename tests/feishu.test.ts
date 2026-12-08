import test from "node:test";
import assert from "node:assert/strict";
import { appearance } from "../src/plugins/feishu/appearance.ts";
import {
  normalizeLayout,
  fitLayout,
  migrateLayout,
} from "../src/plugins/feishu/layout.ts";
import { validateManifest } from "../src/plugins/manifest.ts";
import { feishuSettings } from "../src/plugins/feishu/settings.ts";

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
test("Feishu colors follow host mode and isolate light and dark overrides without injecting CSS", () => {
  assert.match(appearance({}), /color-scheme:inherit/);
  const value = appearance({
    colorMode: "dark",
    accentColor: "#123abc",
    colors: {
      light: { panel: "#fefefe" },
      dark: { panel: "#232323", sidebar: "red;display:none" },
    },
  });
  assert.match(value, /color-scheme:dark/);
  assert.match(value, /--fs-accent:#123abc/);
  assert.match(value, /--fs-panel:light-dark\(#fefefe, #232323\)/);
  assert.ok(!value.includes("display:none"));
  assert.doesNotThrow(() => appearance({ colors: { light: null } }));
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
