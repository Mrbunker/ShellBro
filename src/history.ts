import type { HistoryEntry } from "./types.ts";

const KEY = "shell-browser.history";

export function readPreviewHistory(): HistoryEntry[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(items)) return [];
    return items.filter((item): item is HistoryEntry => {
      if (!item || typeof item !== "object") return false;
      try {
        const url = new URL(item.url);
        return (
          ["http:", "https:"].includes(url.protocol) &&
          typeof item.title === "string" &&
          Number.isFinite(item.visitedAt) &&
          Number.isFinite(new Date(item.visitedAt).getTime())
        );
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

export function recordPreviewVisit(url: string, title: string) {
  const parsed = new URL(url);
  if (!["http:", "https:"].includes(parsed.protocol)) return;
  const visits = readPreviewHistory();
  if (visits[0]?.url === parsed.href) visits.shift();
  visits.unshift({ url: parsed.href, title, visitedAt: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(visits.slice(0, 500)));
}

export function filterHistory(visits: HistoryEntry[], query: string) {
  const value = query.trim().toLowerCase();
  return visits.filter((visit) =>
    `${visit.title} ${visit.url}`.toLowerCase().includes(value),
  );
}
