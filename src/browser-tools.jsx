import React, { useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogClose,
} from "@ui-sdk/react/dialog";
import "./browser-tools.css";

export function createBrowserTools({
  action,
  navigate,
  getHistory,
  overlay,
  scheduleBounds,
}) {
  let slot, bar, barRoot;
  let query = "",
    findOpen = false,
    found = null,
    requestId = 0,
    timer,
    exists = true;
  let historyOpen = false,
    visits = [],
    historyFilter = "",
    historyError = "";
  const historyContainer = document.createElement("div");
  document.body.append(historyContainer);
  const historyRoot = createRoot(historyContainer);
  function renderBar() {
    if (slot)
      slot.style.setProperty(
        "--browser-toolbar-height",
        findOpen ? "44px" : "0px",
      );
    barRoot?.render(<FindBar />);
    scheduleBounds();
  }
  function find(backwards = false) {
    clearTimeout(timer);
    if (!exists || !query.trim()) return;
    found = null;
    const id = ++requestId;
    renderBar();
    void action("find", { query, backwards, requestId: id });
  }
  function closeFind(focus = true) {
    if (!findOpen) return;
    findOpen = false;
    ++requestId;
    clearTimeout(timer);
    renderBar();
    if (focus) void action("focus-page");
  }
  function FindBar() {
    const input = useRef();
    useLayoutEffect(() => {
      if (findOpen) {
        input.current?.focus();
        input.current?.select();
      }
    }, [findOpen]);
    if (!findOpen) return null;
    return (
      <div className="browser-find">
        <Input
          ref={input}
          aria-label="查找页面文字"
          value={query}
          onValueChange={(value) => {
            query = value;
            found = null;
            renderBar();
            clearTimeout(timer);
            timer = setTimeout(() => find(false), 200);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeFind();
            }
            if (event.key === "Enter") {
              event.preventDefault();
              find(event.shiftKey);
            }
          }}
        />
        <span role="status">
          {found === null ? "" : found ? "已找到" : "未找到"}
        </span>
        <Button
          aria-label="上一个匹配"
          disabled={!query.trim()}
          onClick={() => find(true)}
        >
          ↑
        </Button>
        <Button
          aria-label="下一个匹配"
          disabled={!query.trim()}
          onClick={() => find(false)}
        >
          ↓
        </Button>
        <Button aria-label="关闭查找" onClick={() => closeFind()}>
          ×
        </Button>
      </div>
    );
  }
  async function closeHistory() {
    historyOpen = false;
    renderHistory();
  }
  function renderHistory() {
    historyRoot.render(<History />);
  }
  function History() {
    const filtered = visits.filter((item) =>
      `${item.title} ${item.url}`
        .toLowerCase()
        .includes(historyFilter.toLowerCase()),
    );
    return (
      <Dialog
        open={historyOpen}
        onOpenChange={(value) => {
          historyOpen = value;
          renderHistory();
        }}
        onOpenChangeComplete={(value) => {
          if (!value) void overlay("history", false);
        }}
      >
        <DialogBackdrop className="settings-backdrop" />
        <DialogContent id="browser-history">
          <header className="settings-header">
            <DialogTitle>历史记录</DialogTitle>
            <DialogClose aria-label="关闭历史记录" className="settings-close">
              ×
            </DialogClose>
          </header>
          <div className="history-content">
            <Input
              aria-label="搜索历史记录"
              value={historyFilter}
              onValueChange={(value) => {
                historyFilter = value;
                renderHistory();
              }}
            />
            {historyError && <p role="alert">{historyError}</p>}
            <div className="history-list">
              {filtered.map((item, index) => (
                <Button
                  className="history-entry"
                  key={`${item.visitedAt}-${index}`}
                  onClick={async () => {
                    await navigate(item.url);
                    await closeHistory();
                  }}
                >
                  <span>
                    <strong>{item.title || item.url}</strong>
                    <small>{item.url}</small>
                  </span>
                  <time>
                    {new Date(item.visitedAt).toLocaleString("zh-CN", {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </Button>
              ))}
              {!filtered.length && (
                <p className="history-empty">暂无浏览记录</p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }
  return {
    mount(target) {
      barRoot?.unmount();
      slot = target;
      bar = document.createElement("div");
      bar.className = "browser-toolbar";
      slot.append(bar);
      barRoot = createRoot(bar);
      const content = document.createElement("div");
      content.className = "native-browser-content";
      content.setAttribute("data-native-content", "");
      slot.append(content);
      renderBar();
      return content;
    },
    unmount() {
      barRoot?.unmount();
      barRoot = undefined;
      slot = undefined;
    },
    openFind() {
      if (!exists) return;
      findOpen = true;
      renderBar();
    },
    findNext: find,
    closeFind,
    setExists(value) {
      exists = value;
      if (!value) closeFind(false);
    },
    onNavigation() {
      found = null;
      closeFind(false);
    },
    onFindResult(result) {
      if (result.requestId === requestId && result.query === query) {
        found = result.found;
        renderBar();
      }
    },
    async openHistory() {
      historyError = "";
      historyFilter = "";
      try {
        visits = await getHistory();
      } catch (error) {
        historyError = String(error);
      }
      await overlay("history", true);
      historyOpen = true;
      renderHistory();
    },
  };
}
