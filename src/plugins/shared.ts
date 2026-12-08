export const escapeHtml = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      (
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        }) as Record<string, string>
      )[character],
  );

const paths: Record<string, string> = {
  "wechat-chat":
    '<path d="M12 2C5.9 2 1 6.3 1 11.5c0 3 1.6 5.7 4.1 7.4L4 22l4.1-2c1.2.4 2.5.6 3.9.6 6.1 0 11-4.2 11-9.4S18.1 2 12 2Z"/>',
  "wechat-contacts":
    '<circle cx="9" cy="6.5" r="4"/><path d="M1.5 19.5c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5c-3.5 1.7-11.5 1.7-15 0ZM17 8h4M18 12h4M19 16h2"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 11 11 0 0 1-4-.8L3 21l1.5-5A8.5 8.5 0 1 1 21 11.5Z"/>',
  contacts:
    '<circle cx="10" cy="7" r="4"/><path d="M2 21v-2a6 6 0 0 1 12 0v2H2ZM18 7h4M18 12h4M18 17h4"/>',
  cube: '<path d="m12 2 10 6v9l-10 6-10-6V8l10-6ZM2 8l10 6 10-6M12 14v9"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16 8-3 5-5 3 3-5 5-3Z"/>',
  phone:
    '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  plus: '<circle cx="12" cy="12" r="10"/><path d="M6 12h12M12 6v12"/>',
  more: '<circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="20" cy="12" r="1" fill="currentColor"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  settings:
    '<path d="m9 3 .7-2h4.6l.7 2 2 1.2 2.2-.4 2.3 4-1.5 1.6v2.3l1.5 1.6-2.3 4-2.2-.4-2 1.2-.7 2H9.7l-.7-2-2-1.2-2.2.4-2.3-4L4 13.7v-2.3L2.5 9.8l2.3-4 2.2.4L9 5Z"/><circle cx="12" cy="11.5" r="3.3"/>',
  appearance: '<path d="m12 2 3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1 3-5Z"/>',
  "chat-history":
    '<path d="M12 2a9 9 0 0 1 9 9c0 5-4 9-9 9-1.6 0-3.1-.4-4.4-1.1L3 21l1.4-5A9 9 0 0 1 12 2Z"/><circle cx="8" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="11" r=".9" fill="currentColor" stroke="none"/><circle cx="16" cy="11" r=".9" fill="currentColor" stroke="none"/>',
  "wechat-call":
    '<path d="m5 2-3 2c-1 5 7 15 12 16l3-3-4-4-2 2c-3-2-5-5-6-7l2-2-2-4Z"/><rect x="13" y="3" width="6" height="5" rx="1"/><path d="m19 5 4-2v5l-4-2"/>',
  call: '<path d="M5 3 2 6c0 8 8 16 16 16l3-3-5-4-3 3-7-7 3-3-4-5Z"/><rect x="14" y="2" width="6" height="5" rx="1"/><path d="m20 4 3-2v5l-3-2"/>',
  smile:
    '<circle cx="12" cy="12" r="10"/><path d="M7 14a5 5 0 0 0 10 0Z"/><circle cx="8" cy="8" r=".8"/><circle cx="16" cy="8" r=".8"/>',
  folder: '<path d="M2 7V4h7l3 3h10v14H2V7ZM2 10h20"/>',
  scissors:
    '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="18" r="3"/><path d="m5 2 12 13M19 2 7 15"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v3a7 7 0 0 0 14 0v-3M12 20v3"/>',
  voice:
    '<circle cx="12" cy="12" r="10"/><path d="M6 10h2l3-3v10l-3-3H6Z" fill="currentColor" stroke="none"/><path d="M14 9a5 5 0 0 1 0 6M16.5 6.5a8 8 0 0 1 0 11"/>',
};

export function icon(name: string, className = "") {
  return `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.chat}</svg>`;
}

export function themePicker(
  _themes: unknown,
  _selected: unknown,
  id = "theme-picker",
) {
  return `<div id="${id}" data-ui="theme-picker"></div>`;
}

export function addressForm(className = "") {
  return `<form id="address-form" class="${className}"><div data-ui="address"></div></form>`;
}
