export function browserShortcut(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
  mac = true,
) {
  const modifier = mac ? event.metaKey : event.ctrlKey;
  const key = event.key.toLowerCase();
  if (modifier && event.altKey && key === "b" && !event.shiftKey)
    return "bookmarks-manage";
  if (!modifier || event.altKey) return null;
  if (key === "d" && !event.shiftKey) return "bookmark-add";
  if (key === "b" && event.shiftKey) return "bookmarks";
  if (key === "w" && !event.shiftKey) return "close";
  if (key === "t" && event.shiftKey) return "reopen";
  if (key === "r") return event.shiftKey ? "force-reload" : "reload";
  if ((key === "[" || event.code === "BracketLeft") && !event.shiftKey)
    return "back";
  if ((key === "]" || event.code === "BracketRight") && !event.shiftKey)
    return "forward";
  if (key === "arrowup" && !event.shiftKey) return "top";
  if (key === "arrowdown" && !event.shiftKey) return "bottom";
  if (key === "l" && !event.shiftKey) return "focus-address";
  if (key === "f" && !event.shiftKey) return "find";
  if (key === "g") return event.shiftKey ? "find-previous" : "find-next";
  if (key === "y" && !event.shiftKey) return "history";
  if (key === "+" || key === "=") return "zoom-in";
  if (key === "-" && !event.shiftKey) return "zoom-out";
  if (key === "0" && !event.shiftKey) return "zoom-reset";
  return null;
}
