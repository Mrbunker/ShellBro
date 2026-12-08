export function getInputPlaceholder(value: unknown, contactName: string) {
  return typeof value === "string" && value.trim()
    ? value
    : `发送给 ${contactName}`;
}
