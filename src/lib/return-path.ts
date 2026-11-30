/**
 * Where the owner lands after logging in, e.g. a booking opened from a link on
 * the glamping site (`/app/bokningar?booking=…`). Only paths inside the
 * operator app are kept, so a crafted login link can never send anyone to
 * another site or back to the login page.
 */
export function safeReturnPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 600) return undefined;
  if (!/^\/app(?:[/?#]|$)/.test(value)) return undefined;
  // Protocol-relative tricks, backslashes, whitespace and control characters.
  const control = [...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
  if (value.includes("//") || value.includes("\\") || /\s/.test(value) || control) return undefined;
  if (/^\/app\/login(?:[/?#]|$)/.test(value)) return undefined;
  // The plain dashboard is where login goes anyway.
  if (value === "/app" || value === "/app/") return undefined;
  return value;
}
