// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-i18n-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const LANGUAGES = Object.freeze([["fr", "Français"], ["en", "English"]]);
export function chooseLanguage(setting, systemLanguages = []) {
  if (setting === "fr" || setting === "en")
    return setting;
  for (const tag of systemLanguages) {
    const language = String(tag ?? "").toLowerCase().split(/[-_]/)[0] ?? "";
    if (language === "fr" || language === "en")
      return language;
  }
  return "en";
}
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function createTranslator(catalog = {}, { minFixed = 0 } = {}) {
  const exact = new Map;
  const patterns = [];
  for (const [french, other] of Object.entries(catalog)) {
    exact.set(french, other);
    if (!/\{\d+\}/.test(french))
      continue;
    const fixed = french.replace(/\{\d+\}|\s/g, "").length;
    if (fixed < minFixed)
      continue;
    const names = [...french.matchAll(/\{(\d+)\}/g)].map((match) => match[1] ?? "");
    const source = french.split(/\{\d+\}/).map(escape).join("(.+?)");
    patterns.push({ regex: new RegExp(`^${source}$`, "s"), names, other, fixed });
  }
  patterns.sort((a, b) => b.fixed - a.fixed);
  return (text) => {
    const value = String(text);
    const trimmed = value.trim();
    if (!trimmed)
      return;
    const lead = value.slice(0, value.indexOf(trimmed[0] ?? ""));
    const tail = value.slice(lead.length + trimmed.length);
    const found = exact.get(trimmed);
    if (found !== undefined)
      return lead + found + tail;
    for (const { regex, names, other } of patterns) {
      const match = regex.exec(trimmed);
      if (!match)
        continue;
      const values = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]));
      return lead + other.replace(/\{(\d+)\}/g, (_, name) => values[name] ?? "") + tail;
    }
    return;
  };
}
export function labelNames(catalog = {}) {
  const english = createTranslator(catalog, { minFixed: 8 });
  const french = createTranslator(Object.fromEntries(Object.entries(catalog).map(([fr, en]) => [en, fr])), { minFixed: 8 });
  return (text) => [...new Set([text, english(text), french(text)].filter((name) => name !== undefined))];
}
export function format(text, values = {}) {
  return String(text).replace(/\{(\w+)\}/g, (whole, name) => (name in values) ? String(values[name]) : whole);
}
export const placeholders = (text) => [...String(text).matchAll(/\{(\d+)\}/g)].map((match) => match[1] ?? "").sort();
