import { initializeConfiguration } from "./config-store.ts";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Input } from "@ui-sdk/react/input";
import { Button } from "@ui-sdk/react/button";
import type { HistoryEntry } from "./types.ts";
import { filterHistory, readPreviewHistory } from "./history.ts";
import { initializeAppearance } from "./appearance.ts";
import { errorMessage } from "./errors.ts";
import { requireElement } from "./dom.ts";
import "@ui-sdk/core/web.css";
import "./history-page.css";

await initializeConfiguration(true);
const stopAppearance = initializeAppearance();
window.addEventListener("pagehide", stopAppearance, { once: true });

function HistoryPage() {
  const [visits, setVisits] = useState<HistoryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function goBack() {
    try {
      if (isTauri()) {
        await invoke("history_action", { action: "back" });
      } else if (window.parent !== window) {
        window.parent.postMessage(
          { type: "shellbro-history-action", action: "back" },
          location.origin,
        );
      } else {
        window.history.back();
      }
    } catch (error) {
      setError(errorMessage(error));
    }
  }
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const entries = isTauri()
          ? await invoke<HistoryEntry[]>("get_history")
          : readPreviewHistory();
        if (active) {
          setVisits(entries);
          setError("");
        }
      } catch (error) {
        if (active) setError(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    }
    const onStorage = () => void refresh();
    const onPageShow = () => void refresh();
    void refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);
  const filtered = filterHistory(visits, query);
  return (
    <main className="history-page">
      <header>
        <div className="history-heading">
          <Button
            className="history-back"
            aria-label="返回上一页"
            title="返回上一页"
            disabled={window.history.length <= 1}
            onClick={() => void goBack()}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m14 6-6 6 6 6" />
            </svg>
          </Button>
          <h1>历史记录</h1>
        </div>
        <div className="history-actions">
          <Input
            aria-label="搜索历史记录"
            placeholder="搜索历史记录"
            value={query}
            onValueChange={setQuery}
          />
        </div>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : loading ? (
        <p role="status" className="history-empty">
          正在加载…
        </p>
      ) : (
        <>
          <p className="history-count" role="status">
            {filtered.length} 条记录
          </p>
          <div className="history-list">
            {filtered.map((visit, index) => (
              <a
                className="history-entry"
                key={`${visit.visitedAt}-${index}`}
                href={visit.url}
                onClick={(event) => {
                  if (
                    !isTauri() &&
                    window.parent !== window &&
                    !event.ctrlKey &&
                    !event.metaKey &&
                    !event.shiftKey &&
                    !event.altKey
                  ) {
                    event.preventDefault();
                    window.parent.postMessage(
                      { type: "shellbro-history-open", url: visit.url },
                      location.origin,
                    );
                  }
                }}
              >
                <span>
                  <strong>{visit.title || visit.url}</strong>
                  <small>{visit.url}</small>
                </span>
                <time dateTime={new Date(visit.visitedAt).toISOString()}>
                  {new Date(visit.visitedAt).toLocaleString("zh-CN", {
                    month: "numeric",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </a>
            ))}
            {!filtered.length && (
              <p className="history-empty">
                {query ? "没有匹配的历史记录" : "暂无浏览记录"}
              </p>
            )}
          </div>
        </>
      )}
    </main>
  );
}

createRoot(requireElement(document, "#history")).render(<HistoryPage />);
