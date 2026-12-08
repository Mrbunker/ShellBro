import test from "node:test";
import assert from "node:assert/strict";
import { getInputPlaceholder } from "../src/plugins/feishu/placeholder.ts";

test("custom placeholders display literal text, including former variable tokens", () => {
  assert.equal(
    getInputPlaceholder("对 {联系人名} 说点什么", "吴奇新"),
    "对 {联系人名} 说点什么",
  );
  assert.equal(getInputPlaceholder("普通提示 $&", "吴奇新"), "普通提示 $&");
  assert.equal(getInputPlaceholder("自定义提示", "吴奇新"), "自定义提示");
});

test("empty placeholders use the current contact's name", () => {
  assert.equal(getInputPlaceholder("", "吴奇新"), "发送给 吴奇新");
  assert.equal(getInputPlaceholder("   ", "吴奇新"), "发送给 吴奇新");
  assert.equal(getInputPlaceholder(undefined, "吴奇新"), "发送给 吴奇新");
  assert.equal(getInputPlaceholder(false, "吴奇新"), "发送给 吴奇新");
  assert.equal(getInputPlaceholder("", "苏小波"), "发送给 苏小波");
});
