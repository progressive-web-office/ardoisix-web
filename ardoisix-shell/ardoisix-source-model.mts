// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// The language of the source of an open file, shown on the button and menu item of its
// source mode: notes are Markdown, canvases JSON Canvas, bases YAML.

const FORMATS: Readonly<Record<string, string>> = {md: 'Markdown', canvas: 'JSON', base: 'YAML', inkml: 'InkML', svg: 'SVG'}

/** The language of the source of the file at `path`: `Markdown`, `JSON`, `YAML` or `Texte`. */
export function sourceFormat(path: unknown): string {
  const extension = /\.([^./]+)$/.exec(String(path ?? ''))?.[1]?.toLowerCase()
  return extension === undefined ? 'Markdown' : FORMATS[extension] ?? 'Texte'
}
