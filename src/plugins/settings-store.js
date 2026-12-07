export function getPluginSettings(theme) {
  let saved = {};
  try {
    saved =
      JSON.parse(
        localStorage.getItem(`shell-browser.plugin.${theme.id}.settings`),
      ) || {};
  } catch {}
  return Object.fromEntries(
    (theme.settings || []).map((field) => [
      field.key,
      field.type === "switch"
        ? typeof saved[field.key] === "boolean"
          ? saved[field.key]
          : (field.default ?? false)
        : (saved[field.key] ??
          field.default ??
          (field.type === "json" ? {} : "")),
    ]),
  );
}

export function savePluginSettings(theme, value) {
  const current = { ...getPluginSettings(theme), ...value };
  localStorage.setItem(
    `shell-browser.plugin.${theme.id}.settings`,
    JSON.stringify(current),
  );
  return current;
}
