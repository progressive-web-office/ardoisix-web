// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-ink-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const INK_LANGUAGE = "inkml";
export const EMPTY_INK = '<ink xmlns="http://www.w3.org/2003/InkML"/>';
export function inkFileTarget(href) {
  const raw = String(href ?? "").trim().replace(/^<|>$/g, "");
  if (!raw || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw))
    return null;
  const path = raw.split(/[?#]/)[0] ?? "";
  try {
    return /\.inkml$/i.test(decodeURIComponent(path)) ? path : null;
  } catch {
    return null;
  }
}
export const INK_BLOCK_LIMIT = 64 * 1024;
export function isInkInfo(info) {
  return (String(info ?? "").trim().split(/\s+/)[0] ?? "").toLowerCase() === INK_LANGUAGE;
}
export function inkText(text) {
  return String(text ?? "").replace(/^\s*<\?xml[^>]*\?>/, "").trim();
}
export function inkFence(text) {
  const longest = Math.max(0, ...[...String(text).matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${INK_LANGUAGE}
${text}
${fence}`;
}
export function inkPlace(format, text) {
  if (format === "svg")
    return "shapes";
  if (format !== "inkml")
    return null;
  return new TextEncoder().encode(String(text)).length > INK_BLOCK_LIMIT ? "large" : "note";
}
