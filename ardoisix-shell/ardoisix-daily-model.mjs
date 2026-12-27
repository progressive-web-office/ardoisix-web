// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-daily-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const DAILY_KEY = "ardoisix.daily";
export const DEFAULT_DAILY = Object.freeze({ format: "YYYY/MM/YYYY-MM-DD", folder: "Daily notes", template: "", heading: "full" });
export const DEFAULT_DAILY_TEMPLATE = `---
date: {{date:YYYY-MM-DD}}
timestamp: "{{date:YYYY-MM-DD}}T{{time}}"
year: "[[{{date:YYYY}}]]"
MOC:
type: "[[Daily note]]"
title:
description:
tags:
  - "#daily"
see also:
previously:
events:
references:
subsequently:
---

# {{heading}}

`;
const MAX_SETTING = 200;
const cleanFolder = (folder) => folder.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
const text = (value, fallback) => typeof value === "string" && value.trim() && value.length <= MAX_SETTING ? value : fallback;
export function loadDaily(storage) {
  let saved = {};
  try {
    saved = JSON.parse(storage?.getItem?.(DAILY_KEY) ?? "{}") ?? {};
  } catch {
    saved = {};
  }
  return {
    format: text(saved["format"], DEFAULT_DAILY.format),
    folder: typeof saved["folder"] === "string" && saved["folder"].length <= MAX_SETTING ? cleanFolder(saved["folder"]) : DEFAULT_DAILY.folder,
    template: typeof saved["template"] === "string" && saved["template"].length <= MAX_SETTING ? saved["template"].trim() : "",
    heading: text(saved["heading"], DEFAULT_DAILY.heading)
  };
}
export function dailySettings(vault) {
  const value = (key) => vault?.[key];
  const folder = value("dailyFolder"), template = value("dailyTemplate");
  return {
    format: text(value("dailyFormat"), DEFAULT_DAILY.format),
    folder: typeof folder === "string" && folder.length <= MAX_SETTING ? cleanFolder(folder) : DEFAULT_DAILY.folder,
    template: typeof template === "string" && template.length <= MAX_SETTING ? template.trim() : "",
    heading: text(value("dailyHeading"), DEFAULT_DAILY.heading)
  };
}
export function dailyPatch(settings) {
  return {
    dailyFolder: cleanFolder(settings.folder ?? ""),
    dailyFormat: settings.format,
    dailyHeading: settings.heading,
    dailyTemplate: settings.template ?? ""
  };
}
export function saveDaily(storage, settings) {
  try {
    storage?.setItem?.(DAILY_KEY, JSON.stringify({ ...settings, folder: cleanFolder(settings.folder ?? "") }));
  } catch {}
}
const TOKEN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|ww|HH|mm/g;
const pad = (n, width = 2) => String(n).padStart(width, "0");
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - start.getTime()) / 86400000 + 1) / 7);
}
export function formatDate(date, format, lang) {
  const name = (options) => new Intl.DateTimeFormat(lang, options).format(date);
  return format.replace(TOKEN, (token, literal) => {
    if (literal !== undefined)
      return literal;
    switch (token) {
      case "YYYY":
        return pad(date.getFullYear(), 4);
      case "YY":
        return pad(date.getFullYear() % 100);
      case "MMMM":
        return name({ month: "long" });
      case "MMM":
        return name({ month: "short" });
      case "MM":
        return pad(date.getMonth() + 1);
      case "M":
        return String(date.getMonth() + 1);
      case "DD":
        return pad(date.getDate());
      case "D":
        return String(date.getDate());
      case "dddd":
        return name({ weekday: "long" });
      case "ddd":
        return name({ weekday: "short" });
      case "ww":
        return pad(isoWeek(date));
      case "HH":
        return pad(date.getHours());
      case "mm":
        return pad(date.getMinutes());
      default:
        return token;
    }
  });
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function formatPattern(format) {
  const groups = [];
  let source = "";
  let at = 0;
  for (const m of format.matchAll(TOKEN)) {
    source += escape(format.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[1] !== undefined) {
      source += escape(m[1]);
      continue;
    }
    const kind = m[0];
    groups.push(kind);
    source += kind === "YYYY" ? "(\\d{4})" : ["YY", "MM", "DD", "ww", "HH", "mm"].includes(kind) ? "(\\d{2})" : kind === "M" || kind === "D" ? "(\\d{1,2})" : "([^/]+?)";
  }
  source += escape(format.slice(at));
  return { pattern: new RegExp(`^${source}$`, "iu"), groups };
}
function dayOf(text, format) {
  const { pattern, groups } = formatPattern(format);
  const m = pattern.exec(text);
  if (!m)
    return;
  let year, month, day;
  groups.forEach((kind, i) => {
    const v = m[i + 1];
    if (kind === "YYYY")
      year = Number(v);
    else if (kind === "YY")
      year = 2000 + Number(v);
    else if (kind === "MM" || kind === "M")
      month = Number(v);
    else if (kind === "DD" || kind === "D")
      day = Number(v);
  });
  if (year === undefined || month === undefined || day === undefined)
    return;
  const d = new Date(year, month - 1, day);
  if (d.getMonth() !== month - 1 || d.getDate() !== day)
    return;
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}
function underFolder(path, settings) {
  const folder = cleanFolder(settings.folder);
  if (!folder)
    return path;
  return path.toLowerCase().startsWith(`${folder.toLowerCase()}/`) ? path.slice(folder.length + 1) : undefined;
}
export function dateOfNote(path, settings) {
  return dailyMatch(path, settings)?.day;
}
function dailyMatch(path, settings) {
  const inside = underFolder(path, settings);
  if (inside === undefined)
    return;
  const rest = inside.replace(/\.(md|markdown)$/i, "");
  if (rest === inside)
    return;
  const exact = dayOf(rest, settings.format);
  if (exact)
    return { day: exact, exact: true };
  const last = settings.format.split("/").pop() ?? "";
  if (last === settings.format && !rest.includes("/"))
    return;
  const named = dayOf(rest.split("/").pop() ?? "", last);
  return named ? { day: named, exact: false } : undefined;
}
export function dailyPath(date, settings, lang) {
  const folder = cleanFolder(settings.folder);
  return `${folder ? `${folder}/` : ""}${formatDate(date, settings.format, lang)}.md`;
}
export function formatHeading(date, heading, lang) {
  const style = heading.trim();
  if (["full", "long", "medium", "short"].includes(style)) {
    const words = new Intl.DateTimeFormat(lang, { dateStyle: style }).format(date);
    return words.charAt(0).toLocaleUpperCase(lang) + words.slice(1);
  }
  return formatDate(date, style, lang);
}
export function fillTemplate(template, date, title, settings, lang, now = new Date) {
  return template.replace(/\{\{\s*(title|date|time|heading)(?::([^}]*))?\s*\}\}/g, (_, field, format) => field === "title" ? title : field === "heading" ? formatHeading(date, format?.trim() || settings.heading, lang) : field === "time" ? formatDate(now, format?.trim() || "HH:mm", lang) : formatDate(date, format?.trim() || (settings.format.split("/").pop() ?? settings.format), lang));
}
const NEW_NOTE_FIELDS = Object.freeze({ format: "YYYY-MM-DD", folder: "", template: "", heading: "full" });
export function newNoteText(template, title, date = new Date, lang) {
  return fillTemplate(template, date, title, NEW_NOTE_FIELDS, lang, date);
}
export function dailyText(date, settings, template, lang, now) {
  const title = formatDate(date, settings.format, lang).split("/").pop() ?? "";
  return fillTemplate(template ?? DEFAULT_DAILY_TEMPLATE, date, title, settings, lang, now);
}
export const dayKey = (date) => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export function notesByDay(paths, settings) {
  const days = new Map, exact = new Set;
  for (const path of paths) {
    const match = dailyMatch(path, settings);
    if (!match || exact.has(match.day) || days.has(match.day) && !match.exact)
      continue;
    days.set(match.day, path);
    if (match.exact)
      exact.add(match.day);
  }
  return days;
}
export function monthGrid(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return { lead, days: Array.from({ length: count }, (_, i) => new Date(year, month, i + 1)) };
}
