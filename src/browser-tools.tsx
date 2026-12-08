import type { Root } from "react-dom/client";
import type { BrowserAction, ActionOptions, FindResult } from "./types.ts";
interface BrowserToolsOptions {
  action: (action: BrowserAction, extra?: ActionOptions) => Promise<void>;
  scheduleBounds: () => void;
}
import { useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import "./browser-tools.css";

export function createBrowserTools({
  action,
  scheduleBounds,
}: BrowserToolsOptions) {
  let slot: HTMLElement | undefined,
    bar: HTMLDivElement,
    barRoot: Root | undefined;
  let query = "",
    findOpen = false,
    found: boolean | null = null,
    requestId = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    exists = true;
  function renderBar() {
    if (slot)
      slot.style.setProperty(
        "--browser-toolbar-height",
        findOpen ? "44px" : "0px",
      );
    barRoot?.render(<FindBar open={findOpen} />);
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
  function FindBar({ open }: { open: boolean }) {
    const input = useRef<HTMLInputElement>(null);
    useLayoutEffect(() => {
      if (open) {
        input.current?.focus();
        input.current?.select();
      }
    }, [open]);
    if (!open) return null;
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
  return {
    mount(target: HTMLElement) {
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
    setExists(value: boolean) {
      exists = value;
      if (!value) closeFind(false);
    },
    onNavigation() {
      found = null;
      closeFind(false);
    },
    onFindResult(result: FindResult) {
      if (result.requestId === requestId && result.query === query) {
        found = result.found;
        renderBar();
      }
    },
  };
}
