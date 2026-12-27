// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Daily notes: one note per day, named after its date in a format the user chooses
// (`YYYY/MM/YYYY-MM-DD` by default), in a folder (`Daily notes` by default), written
// from a template. The same conventions as the notes of Progressive Web Office, so a
// folder opened by both finds the same notes. Pure functions, tested in
// tests/unit/daily-model.test.ts.

/** Settings of daily notes: the format of their paths, their folder, template and heading. */
export interface DailySettings {
  format: string
  folder: string
  template: string
  heading: string
}
/** A storage of settings: localStorage or a stand-in. */
export interface SettingsStorage {
  getItem?(key: string): string | null
  setItem?(key: string, value: string): void
}

export const DAILY_KEY = 'ardoisix.daily'
export const DEFAULT_DAILY: Readonly<DailySettings> = Object.freeze({format: 'YYYY/MM/YYYY-MM-DD', folder: 'Daily notes', template: '', heading: 'full'})

/** The template of daily notes when none is chosen. */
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

`

const MAX_SETTING = 200
const cleanFolder = (folder: string): string => folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
const text = (value: unknown, fallback: string): string => typeof value === 'string' && value.trim() && value.length <= MAX_SETTING ? value : fallback

/** Settings read from a storage (localStorage or a stand-in); defaults for anything else. */
export function loadDaily(storage: SettingsStorage | null | undefined): DailySettings {
  let saved: Record<string, unknown> = {}
  try { saved = JSON.parse(storage?.getItem?.(DAILY_KEY) ?? '{}') ?? {} } catch { saved = {} }
  return {
    format: text(saved['format'], DEFAULT_DAILY.format),
    folder: typeof saved['folder'] === 'string' && saved['folder'].length <= MAX_SETTING ? cleanFolder(saved['folder']) : DEFAULT_DAILY.folder,
    template: typeof saved['template'] === 'string' && saved['template'].length <= MAX_SETTING ? saved['template'].trim() : '',
    heading: text(saved['heading'], DEFAULT_DAILY.heading),
  }
}

/** Settings of daily notes from the vault settings; defaults for anything invalid. */
export function dailySettings(vault: Readonly<Record<string, unknown>> | null | undefined): DailySettings {
  const value = (key: string): unknown => vault?.[key]
  const folder = value('dailyFolder'), template = value('dailyTemplate')
  return {
    format: text(value('dailyFormat'), DEFAULT_DAILY.format),
    folder: typeof folder === 'string' && folder.length <= MAX_SETTING ? cleanFolder(folder) : DEFAULT_DAILY.folder,
    template: typeof template === 'string' && template.length <= MAX_SETTING ? template.trim() : '',
    heading: text(value('dailyHeading'), DEFAULT_DAILY.heading),
  }
}

/** The vault settings holding settings of daily notes. */
export function dailyPatch(settings: Partial<DailySettings>): Record<string, string | undefined> {
  return {dailyFolder: cleanFolder(settings.folder ?? ''), dailyFormat: settings.format, dailyHeading: settings.heading,
    dailyTemplate: settings.template ?? ''}
}

/** Settings kept by earlier versions in the WebView storage (one for every vault). */
export function saveDaily(storage: SettingsStorage | null | undefined, settings: Partial<DailySettings>): void {
  try { storage?.setItem?.(DAILY_KEY, JSON.stringify({...settings, folder: cleanFolder(settings.folder ?? '')})) } catch { /* not kept */ }
}

const TOKEN = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|ww|HH|mm/g
const pad = (n: number, width = 2): string => String(n).padStart(width, '0')

/** The ISO week of a date (1–53). */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - start.getTime()) / 86_400_000 + 1) / 7)
}

/** A date written in a format, the names of months and days in `lang`. */
export function formatDate(date: Date, format: string, lang?: string): string {
  const name = (options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(lang, options).format(date)
  return format.replace(TOKEN, (token: string, literal: string | undefined) => {
    if (literal !== undefined) return literal
    switch (token) {
      case 'YYYY': return pad(date.getFullYear(), 4)
      case 'YY': return pad(date.getFullYear() % 100)
      case 'MMMM': return name({month: 'long'})
      case 'MMM': return name({month: 'short'})
      case 'MM': return pad(date.getMonth() + 1)
      case 'M': return String(date.getMonth() + 1)
      case 'DD': return pad(date.getDate())
      case 'D': return String(date.getDate())
      case 'dddd': return name({weekday: 'long'})
      case 'ddd': return name({weekday: 'short'})
      case 'ww': return pad(isoWeek(date))
      case 'HH': return pad(date.getHours())
      case 'mm': return pad(date.getMinutes())
      default: return token
    }
  })
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A regular expression for paths written in `format`, and the token of each group. */
function formatPattern(format: string): {pattern: RegExp, groups: string[]} {
  const groups: string[] = []
  let source = ''
  let at = 0
  for (const m of format.matchAll(TOKEN)) {
    source += escape(format.slice(at, m.index))
    at = m.index + m[0].length
    if (m[1] !== undefined) { source += escape(m[1]); continue }
    const kind = m[0]
    groups.push(kind)
    source += kind === 'YYYY' ? '(\\d{4})'
      : ['YY', 'MM', 'DD', 'ww', 'HH', 'mm'].includes(kind) ? '(\\d{2})'
        : kind === 'M' || kind === 'D' ? '(\\d{1,2})' : '([^/]+?)'
  }
  source += escape(format.slice(at))
  return {pattern: new RegExp(`^${source}$`, 'iu'), groups}
}

/** The day a text written in `format` names, as `YYYY-MM-DD`, or undefined. */
function dayOf(text: string, format: string): string | undefined {
  const {pattern, groups} = formatPattern(format)
  const m = pattern.exec(text)
  if (!m) return undefined
  let year: number | undefined, month: number | undefined, day: number | undefined
  groups.forEach((kind, i) => {
    const v = m[i + 1]
    if (kind === 'YYYY') year = Number(v)
    else if (kind === 'YY') year = 2000 + Number(v)
    else if (kind === 'MM' || kind === 'M') month = Number(v)
    else if (kind === 'DD' || kind === 'D') day = Number(v)
  })
  if (year === undefined || month === undefined || day === undefined) return undefined
  const d = new Date(year, month - 1, day)
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return undefined
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`
}

/** Where a note stands under the folder of daily notes (any case), or undefined. */
function underFolder(path: string, settings: DailySettings): string | undefined {
  const folder = cleanFolder(settings.folder)
  if (!folder) return path
  return path.toLowerCase().startsWith(`${folder.toLowerCase()}/`) ? path.slice(folder.length + 1) : undefined
}

/**
 * The day (`YYYY-MM-DD`) a note is for, read from its path; undefined for another note.
 * A note under the folder (whatever its case) is a daily note when its path follows the
 * format, or when its name follows the last part of the format, wherever it is filed.
 */
export function dateOfNote(path: string, settings: DailySettings): string | undefined {
  return dailyMatch(path, settings)?.day
}

function dailyMatch(path: string, settings: DailySettings): {day: string, exact: boolean} | undefined {
  const inside = underFolder(path, settings)
  if (inside === undefined) return undefined
  const rest = inside.replace(/\.(md|markdown)$/i, '')
  if (rest === inside) return undefined
  const exact = dayOf(rest, settings.format)
  if (exact) return {day: exact, exact: true}
  const last = settings.format.split('/').pop() ?? ''
  if (last === settings.format && !rest.includes('/')) return undefined
  const named = dayOf(rest.split('/').pop() ?? '', last)
  return named ? {day: named, exact: false} : undefined
}

/** The path of the note of a day. */
export function dailyPath(date: Date, settings: DailySettings, lang?: string): string {
  const folder = cleanFolder(settings.folder)
  return `${folder ? `${folder}/` : ''}${formatDate(date, settings.format, lang)}.md`
}

/** The date as the title of a daily note: in words of the language, or by a format. */
export function formatHeading(date: Date, heading: string, lang?: string): string {
  const style = heading.trim()
  if (['full', 'long', 'medium', 'short'].includes(style)) {
    const words = new Intl.DateTimeFormat(lang, {dateStyle: style as 'full' | 'long' | 'medium' | 'short'}).format(date)
    return words.charAt(0).toLocaleUpperCase(lang) + words.slice(1)
  }
  return formatDate(date, style, lang)
}

/** A template with `{{title}}`, `{{date}}`, `{{date:FORMAT}}`, `{{time}}` and `{{heading}}` filled. */
export function fillTemplate(template: string, date: Date, title: string, settings: DailySettings, lang?: string, now: Date = new Date()): string {
  return template.replace(/\{\{\s*(title|date|time|heading)(?::([^}]*))?\s*\}\}/g, (_, field: string, format: string | undefined) =>
    field === 'title' ? title
      : field === 'heading' ? formatHeading(date, format?.trim() || settings.heading, lang)
        : field === 'time' ? formatDate(now, format?.trim() || 'HH:mm', lang)
          : formatDate(date, format?.trim() || (settings.format.split('/').pop() ?? settings.format), lang))
}

// The fields of the template of an ordinary new note: its date in ISO form, a full heading.
const NEW_NOTE_FIELDS: Readonly<DailySettings> = Object.freeze({format: 'YYYY-MM-DD', folder: '', template: '', heading: 'full'})

/** The text of a note named `title` from a template, its fields filled as of `date`. */
export function newNoteText(template: string, title: string, date: Date = new Date(), lang?: string): string {
  return fillTemplate(template, date, title, NEW_NOTE_FIELDS, lang, date)
}

/** The text of a new daily note: its template (the built-in one when none) filled. */
export function dailyText(date: Date, settings: DailySettings, template: string | null | undefined, lang?: string, now?: Date): string {
  const title = formatDate(date, settings.format, lang).split('/').pop() ?? ''
  return fillTemplate(template ?? DEFAULT_DAILY_TEMPLATE, date, title, settings, lang, now)
}

/** Local `YYYY-MM-DD` of a date. */
export const dayKey = (date: Date): string => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** The daily notes among paths: day → path, the note at the path of the format first. */
export function notesByDay(paths: Iterable<string>, settings: DailySettings): Map<string, string> {
  const days = new Map<string, string>(), exact = new Set<string>()
  for (const path of paths) {
    const match = dailyMatch(path, settings)
    if (!match || exact.has(match.day) || (days.has(match.day) && !match.exact)) continue
    days.set(match.day, path)
    if (match.exact) exact.add(match.day)
  }
  return days
}

/** A month from Monday (ISO 8601): blank cells before the first day, then each day. */
export function monthGrid(year: number, month: number): {lead: number, days: Date[]} {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7
  const count = new Date(year, month + 1, 0).getDate()
  return {lead, days: Array.from({length: count}, (_, i) => new Date(year, month, i + 1))}
}
