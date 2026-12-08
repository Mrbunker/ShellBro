const ANCHOR_KEY = "shell-browser.timeline";
const clock = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const weekdays = [
  "星期日",
  "星期一",
  "星期二",
  "星期三",
  "星期四",
  "星期五",
  "星期六",
];

export function initializeTimeline() {
  const anchor = Date.now();
  localStorage.setItem(ANCHOR_KEY, String(anchor));
  return anchor;
}

export function timelineAnchor() {
  const saved = Number(localStorage.getItem(ANCHOR_KEY));
  return saved > 0 && saved <= Date.now() ? saved : Date.now();
}

export function minutesAgo(minutes: number, anchor = timelineAnchor()) {
  return anchor - minutes * 60_000;
}

export function formatTimestamp(
  timestamp: number,
  now = Date.now(),
  compact = false,
) {
  const date = new Date(timestamp);
  const current = new Date(now);
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const today = Date.UTC(
    current.getFullYear(),
    current.getMonth(),
    current.getDate(),
  );
  const days = Math.round((today - day) / 86_400_000);
  const time = clock.format(date);
  if (days === 0) return time;
  if (days === 1) return compact ? "昨天" : `昨天 ${time}`;
  if (days > 1 && days < 7)
    return compact
      ? weekdays[date.getDay()]
      : `${weekdays[date.getDay()]} ${time}`;
  const label = `${date.getMonth() + 1}/${date.getDate()}`;
  return compact ? label : `${date.getFullYear()}/${label} ${time}`;
}

export function refreshTimes(root: ParentNode = document, now = Date.now()) {
  root.querySelectorAll<HTMLElement>("[data-timestamp]").forEach((element) => {
    const timestamp = Number(element.dataset.timestamp);
    element.textContent = formatTimestamp(
      timestamp,
      now,
      element.dataset.timeCompact === "true",
    );
    element.setAttribute("datetime", new Date(timestamp).toISOString());
  });
}

export function timeMarkup(timestamp: number, className = "", compact = false) {
  return `<time class="${className}" data-timestamp="${timestamp}" data-time-compact="${compact}">${formatTimestamp(timestamp, Date.now(), compact)}</time>`;
}
