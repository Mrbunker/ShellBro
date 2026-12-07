import { invoke, isTauri } from "@tauri-apps/api/core";
const KEY = "shell-browser.bookmarks";
export function validateBookmark(input) {
  const url = new URL(input.url.trim());
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("请输入 http 或 https 网址");
  return { ...input, url: url.href, title: input.title.trim() || url.hostname };
}
export function readBookmarks() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
}
export function savePreviewBookmark(input) {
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
export function createBookmarksService(getPage) {
  return {
    list: () =>
      isTauri() ? invoke("get_bookmarks") : Promise.resolve(readBookmarks()),
    save: (bookmark) =>
      isTauri()
        ? invoke("save_bookmark", { bookmark })
        : Promise.resolve(savePreviewBookmark(bookmark)),
    remove: (id) => {
      if (isTauri()) return invoke("delete_bookmark", { id });
      localStorage.setItem(
        KEY,
        JSON.stringify(readBookmarks().filter((item) => item.id !== id)),
      );
      return Promise.resolve();
    },
    page: () =>
      isTauri() ? invoke("get_page_info") : Promise.resolve(getPage()),
  };
}
