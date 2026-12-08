import type {
  BookmarksService,
  SetOverlay,
  BrowserAction,
  Bookmark,
  BookmarkInput,
} from "./types.ts";
interface BookmarkToolsOptions {
  service: BookmarksService;
  overlay: SetOverlay;
  navigate: (url: string) => Promise<void>;
  action: (action: BrowserAction) => Promise<void>;
  manage: () => Promise<void>;
  onChanged: () => void;
  openPanel?: () => Promise<void>;
}
import { errorMessage } from "./errors.ts";
import { createRoot } from "react-dom/client";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  createPopoverController,
} from "@ui-sdk/react/popover";
import { Menu, MenuContent, MenuItem, MenuShortcut } from "@ui-sdk/react/menu";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogClose,
} from "@ui-sdk/react/dialog";

const menuActions: [BrowserAction, string, string][] = [
  ["back", "返回上一页", "⌘["],
  ["forward", "前进下一页", "⌘]"],
  ["reload", "刷新页面", "⌘R"],
  ["force-reload", "强制刷新", "⇧⌘R"],
  ["ua-desktop", "使用桌面端 UA", ""],
  ["ua-mobile", "使用移动端 UA", ""],
  ["focus-address", "聚焦地址栏", "⌘L"],
  ["find", "搜索当前页面", "⌘F"],
  ["find-next", "查找下一个", "⌘G"],
  ["find-previous", "查找上一个", "⇧⌘G"],
  ["top", "回到页面顶部", "⌘↑"],
  ["bottom", "前往页面底部", "⌘↓"],
  ["bookmark-add", "收藏当前页面", "⌘D"],
  ["bookmarks", "显示收藏夹", "⇧⌘B"],
  ["bookmarks-manage", "管理收藏夹", "⌥⌘B"],
  ["history", "打开历史记录", "⌘Y"],
  ["zoom-in", "放大页面", "⌘+"],
  ["zoom-out", "缩小页面", "⌘−"],
  ["zoom-reset", "恢复默认缩放", "⌘0"],
  ["close", "关闭当前浏览页面", "⌘W"],
  ["reopen", "重新打开关闭的页面", "⇧⌘T"],
];

export function createBookmarkTools({
  service,
  overlay,
  navigate,
  action,
  manage,
  onChanged,
  openPanel,
}: BookmarkToolsOptions) {
  const controller = createPopoverController();
  let bookmarkAnchor: HTMLElement | undefined,
    menuAnchor: HTMLElement | undefined;
  let panelOpen = false,
    items: Bookmark[] = [],
    filter = "",
    error = "",
    draft: BookmarkInput | null = null,
    busy = false,
    menuOpen = false;
  const container = document.createElement("div");
  document.body.append(container);
  const dialogRoot = createRoot(container);
  function render() {
    dialogRoot.render(<Dialogs />);
  }
  function closePanel() {
    panelOpen = false;
    bookmarkAnchor?.setAttribute("aria-expanded", "false");
    render();
  }
  async function refresh() {
    items = await service.list();
    render();
  }
  async function toggle(anchor?: HTMLElement) {
    bookmarkAnchor =
      anchor ||
      document.querySelector<HTMLElement>(
        '[data-ui="bookmarks-button"] button',
      ) ||
      document.querySelector<HTMLElement>("#open-settings") ||
      undefined;
    panelOpen = !panelOpen;
    bookmarkAnchor?.setAttribute("aria-expanded", String(panelOpen));
    error = "";
    render();
    if (panelOpen) {
      try {
        await refresh();
      } catch (cause) {
        error = String(cause);
        render();
      }
    }
  }
  function closeEditor() {
    draft = null;
    error = "";
    render();
  }
  async function addCurrent() {
    const page = await service.page();
    if (!page) {
      await toggleIfClosed();
      return;
    }
    await refresh();
    closePanel();
    draft = { ...(items.find((item) => item.url === page.url) || page) };
    error = "";
    await overlay("bookmark-editor", true);
    render();
  }
  async function toggleIfClosed() {
    if (!panelOpen) {
      if (openPanel) await openPanel();
      else await toggle();
    }
  }
  async function save() {
    if (!draft) return;
    busy = true;
    error = "";
    render();
    try {
      await service.save(draft);
      await refresh();
      onChanged();
      closeEditor();
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      busy = false;
      render();
    }
  }
  async function remove() {
    if (!draft?.id) return;
    busy = true;
    error = "";
    render();
    try {
      await service.remove(draft.id);
      await refresh();
      onChanged();
      closeEditor();
    } catch (cause) {
      error = errorMessage(cause);
    } finally {
      busy = false;
      render();
    }
  }
  function Panel() {
    if (!panelOpen) return null;
    const visible = items.filter((item) =>
      `${item.title} ${item.url}`.toLowerCase().includes(filter.toLowerCase()),
    );
    return (
      <div className="browser-bookmarks">
        <header>
          <PopoverTitle>收藏夹</PopoverTitle>
          <Button aria-label="关闭收藏夹" onClick={closePanel}>
            ×
          </Button>
        </header>
        <Input
          aria-label="搜索收藏夹"
          value={filter}
          onValueChange={(value) => {
            filter = value;
            render();
          }}
        />
        <div className="bookmark-list">
          {visible.map((item) => (
            <Button
              className="bookmark-entry"
              key={item.id}
              title={item.url}
              onClick={async () => {
                try {
                  await navigate(item.url);
                  closePanel();
                } catch (cause) {
                  error = String(cause);
                  render();
                }
              }}
            >
              <strong>{item.title}</strong>
              <small>{item.url}</small>
            </Button>
          ))}
          {!visible.length && <p className="history-empty">暂无收藏</p>}
          {error && (
            <p role="alert" className="settings-error">
              {error}
            </p>
          )}
        </div>
        <footer>
          <Button
            onClick={() =>
              addCurrent().catch((cause) => {
                error = String(cause);
                render();
              })
            }
          >
            收藏当前页面
          </Button>
          <Button
            onClick={() => {
              closePanel();
              void manage();
            }}
          >
            管理
          </Button>
        </footer>
      </div>
    );
  }
  function Dialogs() {
    return (
      <>
        <Popover
          controller={controller}
          open={panelOpen}
          onOpenChange={(value, details) => {
            const trigger = details.event?.target;
            bookmarkAnchor =
              (trigger instanceof Element
                ? trigger.closest<HTMLElement>(
                    '[data-ui="bookmarks-button"] button',
                  )
                : undefined) ||
              bookmarkAnchor ||
              document.querySelector<HTMLElement>(
                '[data-ui="bookmarks-button"] button',
              ) ||
              document.querySelector<HTMLElement>("#open-settings") ||
              undefined;
            panelOpen = value;
            bookmarkAnchor?.setAttribute("aria-expanded", String(value));
            render();
            if (value)
              void refresh().catch((cause) => {
                error = String(cause);
                render();
              });
          }}
        >
          <PopoverContent
            id="bookmark-popover"
            anchor={bookmarkAnchor}
            finalFocus={bookmarkAnchor}
            side="top"
            align="start"
            sideOffset={8}
            collisionPadding={12}
          >
            <Panel />
          </PopoverContent>
        </Popover>
        <Dialog
          open={!!draft}
          onOpenChange={(value) => {
            if (!value && !busy) closeEditor();
          }}
          onOpenChangeComplete={(value) => {
            if (!value) void overlay("bookmark-editor", false);
          }}
        >
          <DialogBackdrop className="settings-backdrop" />
          <DialogContent id="bookmark-quick-editor">
            <header className="settings-header">
              <DialogTitle>
                {draft?.id ? "编辑收藏" : "收藏当前页面"}
              </DialogTitle>
              <DialogClose
                className="settings-close"
                aria-label="关闭"
                disabled={busy}
              >
                ×
              </DialogClose>
            </header>
            {draft && (
              <form
                className="bookmark-editor"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                <label>
                  名称
                  <Input
                    aria-label="收藏名称"
                    value={draft.title}
                    onValueChange={(title) => {
                      draft = { ...draft!, title };
                      render();
                    }}
                  />
                </label>
                <label>
                  网址
                  <Input
                    aria-label="收藏网址"
                    value={draft.url}
                    onValueChange={(url) => {
                      draft = { ...draft!, url };
                      render();
                    }}
                  />
                </label>
                {error && (
                  <p role="alert" className="settings-error">
                    {error}
                  </p>
                )}
                <div>
                  <Button type="submit" disabled={busy || !draft.url.trim()}>
                    保存
                  </Button>
                  {draft.id && (
                    <Button disabled={busy} onClick={remove}>
                      删除收藏
                    </Button>
                  )}
                  <Button disabled={busy} onClick={closeEditor}>
                    取消
                  </Button>
                </div>
              </form>
            )}
          </DialogContent>
        </Dialog>
        <Menu
          open={menuOpen}
          onOpenChange={(value) => {
            menuOpen = value;
            menuAnchor?.setAttribute("aria-expanded", String(value));
            render();
          }}
          presentation="popover"
        >
          <MenuContent
            id="browser-actions-menu"
            className="browser-actions-list"
            aria-label="浏览器菜单"
            anchor={menuAnchor}
            finalFocus={menuAnchor}
            side="bottom"
            align="end"
            sideOffset={6}
          >
            {menuActions.map(([id, label, key]) => (
              <MenuItem
                key={id}
                value={id}
                label={label}
                onSelect={() => void action(id)}
              >
                <span>{label}</span>
                <MenuShortcut>{key}</MenuShortcut>
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      </>
    );
  }
  return {
    controller,
    refresh,
    toggle,
    addCurrent,
    close: closePanel,
    openMenu(anchor: HTMLElement) {
      menuAnchor = anchor;
      menuOpen = !menuOpen;
      menuAnchor?.setAttribute("aria-expanded", String(menuOpen));
      render();
    },
  };
}
