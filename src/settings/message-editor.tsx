import { isTauri } from "@tauri-apps/api/core";
import {
  configurationStorage,
  flushConfiguration,
  openMessageConfiguration,
} from "../config-store.ts";
import type { Conversation } from "../types.ts";
import { errorMessage } from "../errors.ts";
import { useEffect, useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Textarea } from "@ui-sdk/react/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import {
  getMessageDraft,
  getConversation,
  parseConversation,
  saveMessageDraft,
} from "../chat-messages.ts";

import { messageRules, messageRulePrompt } from "./message-rules.ts";

export default function MessageEditor({
  onMessages,
  defaults,
  defaultContacts,
  storageKey,
  themeId,
}: {
  onMessages: (value: Conversation | null) => Promise<void>;
  defaults: unknown[];
  defaultContacts: unknown[];
  storageKey: string;
  themeId: string;
}) {
  const [draft, setDraft] = useState(() =>
    getMessageDraft(defaults, storageKey, defaultContacts),
  );
  const [error, setError] = useState(() => {
    try {
      parseConversation(draft, defaultContacts);
      return "";
    } catch (error) {
      return errorMessage(error);
    }
  });
  const [status, setStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const latest = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef(Promise.resolve());
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key !== storageKey) return;
      const value = getMessageDraft(defaults, storageKey, defaultContacts);
      clearTimeout(timer.current);
      latest.current = value;
      setDraft(value);
      setStatus("");
      try {
        parseConversation(value, defaultContacts);
        setError("");
      } catch (error) {
        setError(errorMessage(error));
      }
    };
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [storageKey, defaults, defaultContacts]);

  function commit(value: string) {
    clearTimeout(timer.current);
    let messages: Conversation;
    try {
      messages = parseConversation(value, defaultContacts);
    } catch (error) {
      setError(errorMessage(error));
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
          await flushConfiguration();
          if (latest.current === value) {
            configurationStorage.removeItem(`${storageKey}.draft`);
            await flushConfiguration();
            setError("");
            setStatus("已自动保存");
          }
        } catch (error) {
          if (latest.current === value) {
            setError(errorMessage(error));
            setStatus("");
          }
        }
      });
  }
  function edit(value: string) {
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
      setError(errorMessage(error));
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
      setError(errorMessage(error));
    }
  }
  async function openConfiguration() {
    try {
      clearTimeout(timer.current);
      await queue.current.catch(() => {});
      if (configurationStorage.getItem(storageKey) === null) {
        configurationStorage.setItem(
          storageKey,
          JSON.stringify(
            getConversation(defaults, defaultContacts, storageKey),
          ),
        );
      }
      await openMessageConfiguration(themeId);
      setCopyStatus("");
    } catch (error) {
      setCopyStatus(errorMessage(error));
    }
  }
  async function copyRules() {
    try {
      await navigator.clipboard.writeText(
        messageRulePrompt(themeId, defaultContacts),
      );
      setCopyStatus("规则 Prompt 已复制");
    } catch {
      setCopyStatus("复制失败，请检查剪贴板权限");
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
          <Button
            onClick={openConfiguration}
            disabled={!isTauri()}
            title={!isTauri() ? "请在桌面应用中打开配置文件" : undefined}
          >
            打开配置文件
          </Button>
          <Tooltip type="description">
            <TooltipTrigger render={<Button onClick={copyRules} />}>
              复制规则 Prompt
            </TooltipTrigger>
            <TooltipContent
              className="message-rules-tooltip"
              side="bottom"
              align="end"
            >
              {messageRules(themeId)}
            </TooltipContent>
          </Tooltip>
          <Button onClick={format}>格式化</Button>
          <Button id="reset-messages" onClick={reset}>
            恢复默认
          </Button>
        </div>
      </div>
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
        <span role="status">{copyStatus}</span>
      </div>
      <div id="message-json-error" role="alert">
        {error}
      </div>
    </section>
  );
}
