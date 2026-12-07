import React, { useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Textarea } from "@ui-sdk/react/textarea";
import {
  getMessageDraft,
  getConversation,
  parseConversation,
  saveMessageDraft,
} from "../chat-messages.js";

export default function MessageEditor({
  onMessages,
  defaults,
  defaultContacts,
  storageKey,
}) {
  const [draft, setDraft] = useState(() =>
    getMessageDraft(defaults, storageKey, defaultContacts),
  );
  const [error, setError] = useState(() => {
    try {
      parseConversation(draft, defaultContacts);
      return "";
    } catch (error) {
      return error.message;
    }
  });
  const [status, setStatus] = useState("");
  const latest = useRef(draft);
  const timer = useRef();
  const queue = useRef(Promise.resolve());
  useEffect(() => () => clearTimeout(timer.current), []);

  function commit(value) {
    clearTimeout(timer.current);
    let messages;
    try {
      messages = parseConversation(value, defaultContacts);
    } catch (error) {
      setError(error.message);
      setStatus("");
      return;
    }
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        // A newer edit supersedes a queued save.
        if (latest.current !== value) return;
        try {
          if (
            JSON.stringify(messages) !==
            JSON.stringify(
              getConversation(defaults, defaultContacts, storageKey),
            )
          )
            await onMessages(messages);
          if (latest.current === value) {
            setError("");
            setStatus("已自动保存");
          }
        } catch (error) {
          if (latest.current === value) {
            setError(String(error.message || error));
            setStatus("");
          }
        }
      });
  }
  function edit(value) {
    clearTimeout(timer.current);
    latest.current = value;
    setDraft(value);
    setStatus("");
    try {
      saveMessageDraft(value, storageKey);
      parseConversation(value, defaultContacts);
      setError("");
      setStatus("等待保存…");
      timer.current = setTimeout(() => commit(value), 450);
    } catch (error) {
      setError(String(error.message || error));
    }
  }
  function format() {
    try {
      edit(
        JSON.stringify(
          parseConversation(latest.current, defaultContacts),
          null,
          2,
        ),
      );
    } catch (error) {
      setError(error.message);
    }
  }
  async function reset() {
    clearTimeout(timer.current);
    // Invalidate any pending custom edit before restoring the default.
    latest.current = "";
    await queue.current.catch(() => {});
    await onMessages(null);
    const value = JSON.stringify(
      getConversation(defaults, defaultContacts, storageKey),
      null,
      2,
    );
    saveMessageDraft(value, storageKey);
    latest.current = value;
    setDraft(value);
    setError("");
    setStatus("已恢复默认消息");
  }
  return (
    <section className="message-settings">
      <div className="settings-section-heading">
        <h2>消息 JSON</h2>
        <div className="message-actions">
          <Button onClick={format}>格式化</Button>
          <Button id="reset-messages" onClick={reset}>
            恢复默认
          </Button>
        </div>
      </div>
      <p>
        contacts 是会话列表，messages 是聊天消息，格式正确后自动保存。 name
        为会话名称，preview 为列表摘要，pinned 为置顶，active 为当前会话；
        incoming 为对方，outgoing 为自己，text 为聊天文字。
      </p>
      <Textarea
        id="message-json"
        aria-label="消息 JSON"
        aria-describedby="message-json-error"
        aria-invalid={!!error}
        value={draft}
        onValueChange={edit}
        onBlur={() => commit(latest.current)}
        spellCheck={false}
        autoResize={false}
      />
      <div className="message-editor-footer">
        <span id="message-json-status" role="status">
          {status}
        </span>
      </div>
      <div id="message-json-error" role="alert">
        {error}
      </div>
    </section>
  );
}
