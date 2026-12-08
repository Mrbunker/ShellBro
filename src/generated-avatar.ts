// Generated empty-state avatars belong to the host, not a theme image bundle.
export function generatedAvatar(name = "我") {
  const text = Array.from(name.trim() || "我")
    .slice(-2)
    .join("")
    .replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character]!,
    );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="6" fill="#e6e8ec"/><text x="32" y="32" dominant-baseline="central" text-anchor="middle" font-family="PingFang SC,sans-serif" font-size="22" fill="#687280">${text}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function solidAvatar(color = "#90a4ae") {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
