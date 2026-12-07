import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import UAControls, { UA_LABELS } from "./ua-controls.jsx";
import { siteUaMode } from "../site-rules.js";
import { Textarea } from "@ui-sdk/react/textarea";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
export default function SiteSettings({ service, getCurrentUrl, onChange }) {
  const [items, setItems] = useState([]),
    [draft, setDraft] = useState(null),
    [original, setOriginal] = useState(null),
    [filter, setFilter] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const sectionRef = useRef(null);
  const editorRef = useRef(null);
  const listScroll = useRef(null);
  const editing = draft !== null;
  useLayoutEffect(() => {
    if (editing) {
      editorRef.current?.scrollIntoView({ block: "start" });
    } else if (listScroll.current) {
      const { container, top } = listScroll.current;
      container.scrollTop = top;
      listScroll.current = null;
    }
  }, [editing]);
  const refresh = () => service.list().then(setItems);
  useEffect(() => {
    refresh().catch((error) => setError(String(error)));
  }, []);
  function edit(item) {
    if (!draft) {
      const container = sectionRef.current?.closest(".settings-content");
      if (container)
        listScroll.current = { container, top: container.scrollTop };
    }
    setOriginal(item?.domain || null);
    let domain = item?.domain || "";
    if (!item) {
      try {
        domain = new URL(getCurrentUrl()).hostname;
      } catch {}
    }
    setDraft(
      item
        ? { ...item, uaMode: siteUaMode(item) }
        : {
            domain,
            css: "",
            ua: "",
            uaMode: "inherit",
            enabled: true,
            includeSubdomains: true,
          },
    );
    setError("");
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await service.save(draft, original);
      await refresh();
      await onChange();
      setDraft(null);
    } catch (error) {
      setError(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }
  async function remove(domain) {
    setBusy(true);
    setError("");
    try {
      await service.remove(domain);
      await refresh();
      await onChange();
      if (original === domain) setDraft(null);
    } catch (error) {
      setError(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }
  async function toggle(item, value) {
    setBusy(true);
    setError("");
    try {
      await service.save({ ...item, enabled: value }, item.domain);
      await refresh();
      await onChange();
    } catch (error) {
      setError(String(error.message || error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="site-settings" ref={sectionRef}>
      <div className="settings-section-heading">
        <h2>网站设置</h2>
        <div className="site-heading-actions">
          <Input
            aria-label="筛选网站"
            placeholder="筛选网站"
            value={filter}
            onValueChange={setFilter}
          />
          <Button disabled={busy} onClick={() => edit()}>
            添加网站
          </Button>
        </div>
      </div>
      <p>
        网站 UA 可跟随通用设置或单独选择，修改后重新加载当前网站。
        {!isTauri() &&
          "自定义 UA 仅在桌面应用中生效；预览中的 CSS 仅能应用到同源网页。"}
      </p>
      {draft && (
        <form className="site-rule-editor" onSubmit={save} ref={editorRef}>
          <div className="site-editor-heading">
            <label htmlFor="site-rule-domain">域名</label>
            <label className="settings-toggle">
              <span>启用规则</span>
              <Switch
                aria-label="启用规则"
                checked={draft.enabled}
                onCheckedChange={(enabled) => setDraft({ ...draft, enabled })}
              >
                <SwitchThumb />
              </Switch>
            </label>
          </div>
          <Input
            id="site-rule-domain"
            aria-label="网站域名"
            value={draft.domain}
            onValueChange={(domain) => setDraft({ ...draft, domain })}
          />
          <label className="settings-toggle">
            <span>包含子域名</span>
            <Switch
              aria-label="包含子域名"
              checked={draft.includeSubdomains}
              onCheckedChange={(includeSubdomains) =>
                setDraft({ ...draft, includeSubdomains })
              }
            >
              <SwitchThumb />
            </Switch>
          </label>
          <UAControls
            id="site-ua-mode"
            label="网站 User-Agent"
            showLabel
            mode={draft.uaMode}
            custom={draft.ua}
            includeInherit
            onModeChange={(uaMode) => setDraft({ ...draft, uaMode })}
            onCustomChange={(ua) => setDraft({ ...draft, ua })}
          />
          <label>
            自定义 CSS
            <Textarea
              aria-label="自定义 CSS"
              className="site-css"
              value={draft.css}
              onValueChange={(css) => setDraft({ ...draft, css })}
              spellCheck={false}
            />
          </label>
          <div className="site-editor-actions">
            <Button type="submit" disabled={busy || !draft.domain.trim()}>
              保存
            </Button>
            <Button disabled={busy} onClick={() => setDraft(null)}>
              取消
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="settings-error">
          {error}
        </p>
      )}
      <div className="site-rule-list">
        {items
          .filter((item) => !draft || item.domain !== original)
          .filter((item) => item.domain.includes(filter.toLowerCase()))
          .map((item) => (
            <div className="site-rule-row" key={item.domain}>
              <div>
                <strong>{item.domain}</strong>
                <small>
                  {[
                    item.includeSubdomains ? "包含子域名" : "仅此域名",
                    `${UA_LABELS[siteUaMode(item)]} UA`,
                    item.css ? "自定义 CSS" : "无自定义 CSS",
                  ].join(" · ")}
                </small>
              </div>
              <div>
                <Switch
                  aria-label={`启用 ${item.domain}`}
                  checked={item.enabled}
                  disabled={busy}
                  onCheckedChange={(value) => toggle(item, value)}
                >
                  <SwitchThumb />
                </Switch>
                <Button disabled={busy} onClick={() => edit(item)}>
                  编辑
                </Button>
                <Button disabled={busy} onClick={() => remove(item.domain)}>
                  删除
                </Button>
              </div>
            </div>
          ))}
        {!items.length && <p className="settings-empty">暂无网站设置</p>}
      </div>
    </section>
  );
}
