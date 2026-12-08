import type {
  Bookmark,
  BookmarkInput,
  BookmarksService,
  Awaitable,
} from "../types.ts";
import { errorMessage } from "../errors.ts";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
export default function BookmarkManager({
  service,
  revision,
  onNavigate,
  onChanged,
}: {
  service: BookmarksService;
  revision: number;
  onNavigate: (url: string) => Promise<void>;
  onChanged: () => Awaitable;
}) {
  const [items, setItems] = useState<Bookmark[]>([]),
    [query, setQuery] = useState(""),
    [draft, setDraft] = useState<BookmarkInput | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = useCallback(
    () =>
      service
        .list()
        .then(setItems)
        .catch((error) => setError(errorMessage(error))),
    [service],
  );
  useEffect(() => {
    void refresh();
  }, [revision, refresh]);
  async function save() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      await service.save(draft);
      setDraft(null);
      await refresh();
      onChanged();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: number) {
    setBusy(true);
    setError("");
    try {
      await service.remove(id);
      if (draft?.id === id) setDraft(null);
      await refresh();
      onChanged();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const visible = items.filter((item) =>
    `${item.title} ${item.url}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section>
      <div className="settings-section-heading">
        <h2>收藏夹管理</h2>
        <div className="bookmark-heading-actions">
          <Input
            aria-label="筛选收藏夹"
            placeholder="筛选收藏夹"
            value={query}
            onValueChange={setQuery}
          />
          <Button
            onClick={() => {
              setDraft({ title: "", url: "" });
              setError("");
            }}
          >
            添加收藏
          </Button>
        </div>
      </div>
      {draft && (
        <form
          className="bookmark-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <Input
            aria-label="收藏名称"
            value={draft.title}
            onValueChange={(title) => setDraft({ ...draft, title })}
          />
          <Input
            aria-label="收藏网址"
            value={draft.url}
            onValueChange={(url) => setDraft({ ...draft, url })}
          />
          <div>
            <Button type="submit" disabled={busy || !draft.url.trim()}>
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
      <div className="managed-bookmarks">
        {visible.map((item) => (
          <div className="managed-bookmark" key={item.id}>
            <div>
              <strong>{item.title}</strong>
              <small>{item.url}</small>
            </div>
            <div>
              <Button disabled={busy} onClick={() => onNavigate(item.url)}>
                打开
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setDraft({ ...item });
                  setError("");
                }}
              >
                编辑
              </Button>
              <Button disabled={busy} onClick={() => remove(item.id)}>
                删除
              </Button>
            </div>
          </div>
        ))}
        {!visible.length && <p className="settings-empty">暂无收藏</p>}
      </div>
    </section>
  );
}
