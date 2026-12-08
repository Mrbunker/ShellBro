import type { Bookmark, BookmarkInput, PageInfo } from "./types.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
const KEY = "shell-browser.bookmarks";
export function validateBookmark(input: BookmarkInput) {
  const url = new URL(input.url.trim());
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("请输入 http 或 https 网址");
  return { ...input, url: url.href, title: input.title.trim() || url.hostname };
}
export function readBookmarks(): Bookmark[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") || [];
  } catch {
    return [];
  }
}
export function savePreviewBookmark(input: BookmarkInput): Bookmark {
  const bookmark = validateBookmark(input);
  const items = readBookmarks();
  const existing = items.find((item) =>
    bookmark.id ? item.id === bookmark.id : item.url === bookmark.url,
  );
  if (existing) {
    existing.url = bookmark.url;
    existing.title = bookmark.title;
  } else {
    items.unshift({
      ...bookmark,
      id: Math.max(0, ...items.map((item) => item.id)) + 1,
      createdAt: Date.now(),
    });
  }
  localStorage.setItem(KEY, JSON.stringify(items));
  return existing || items[0];
}
export function createBookmarksService(getPage: () => PageInfo | null) {
  return {
    list: () =>
      isTauri()
        ? invoke<Bookmark[]>("get_bookmarks")
        : Promise.resolve(readBookmarks()),
    save: (bookmark: BookmarkInput) =>
      isTauri()
        ? invoke<Bookmark>("save_bookmark", { bookmark })
        : Promise.resolve(savePreviewBookmark(bookmark)),
    remove: (id: number) => {
      if (isTauri()) return invoke<void>("delete_bookmark", { id });
      localStorage.setItem(
        KEY,
        JSON.stringify(readBookmarks().filter((item) => item.id !== id)),
      );
      return Promise.resolve();
    },
    page: () =>
      isTauri()
        ? invoke<PageInfo | null>("get_page_info")
        : Promise.resolve(getPage()),
  };
}
