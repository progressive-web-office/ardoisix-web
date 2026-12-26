// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later

// Rules for code blocks in the visual editor: typed fences, block languages and
// Markdown pasted as plain text. Pure functions, tested in tests/unit/code-model.test.ts.

// Names commonly written after a fence. A first line of a new code block becomes its
// language only when it is one of them, so that a one-word line of code stays code.
export const LANGUAGES: ReadonlySet<string> = new Set(`
  bash c clojure cmake cpp c++ csharp c# css csv dart diff dockerfile elixir elm erlang
  fish fortran fsharp f# glsl go graphql groovy haskell html ini java javascript js json
  json5 jsx julia kotlin latex less lisp lua makefile markdown md matlab mermaid nginx nim
  nix objc ocaml octave perl php plaintext powershell ps1 protobuf python py r racket
  regex ruby rb rust rs sass scala scheme scss sh shell sql svelte swift tex text toml ts
  tsx typescript txt vb verilog vhdl vue wasm xml yaml yml zig zsh
`.trim().split(/\s+/))

const WORD = /^[A-Za-z0-9_+#.-]{1,40}$/

/** `` ``` `` or `~~~` alone on a paragraph, with an optional one-word language. */
export function fenceOpening(text: string): {language: string | null} | null {
  const match = /^ {0,3}(?:`{3,}|~{3,})[ \t]*([^\s`{}]*)[ \t]*$/.exec(text)
  if (!match) return null
  const word = match[1] ?? ''
  return {language: word && WORD.test(word) ? word : null}
}

/** The language named by the only line of a new code block, if it is a known one. */
export function languageLine(text: string): string | null {
  const word = text.trim()
  return WORD.test(word) && LANGUAGES.has(word.toLowerCase()) ? word : null
}

/**
 * Known languages offered by the language field for what is typed: the exact name,
 * then names starting with it, then names containing it, each group sorted.
 */
export function languageChoices(text: string): string[] {
  const query = text.trim().toLowerCase()
  const all = [...LANGUAGES].sort()
  if (!query) return all
  const starts = all.filter(name => name.startsWith(query))
  const contains = all.filter(name => !name.startsWith(query) && name.includes(query))
  return [...starts.filter(name => name === query), ...starts.filter(name => name !== query), ...contains]
}

/** A language typed in the language field: null to remove it, undefined when invalid. */
export function validLanguage(text: string): string | null | undefined {
  const word = text.trim()
  if (!word) return null
  return WORD.test(word) ? word : undefined
}

const BLOCK = /^ {0,3}(?:`{3,}|~{3,}|#{1,6}[ \t]|>|[-*+][ \t]|\d{1,9}[.)][ \t]|\|.*\|[ \t]*$)/m
const INLINE = /\*\*\S(?:.*?\S)?\*\*|__\S(?:.*?\S)?__|\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\([^)\s]+\)|`[^`\n]+`/

/** Whether pasted plain text carries Markdown structure worth converting. */
export function looksLikeMarkdown(text: string): boolean {
  if (/^﻿?---[ \t]*\r?\n/.test(text)) return false
  return BLOCK.test(text) || INLINE.test(text)
}

const STRUCTURED = /<(?:p|h[1-6]|ul|ol|li|pre|table|blockquote)\b/i

/** Convert a plain-text paste as Markdown outside code blocks, unless HTML with structure came with it. */
export function shouldConvertPaste({text, html, inCode}: {text?: string, html?: string, inCode?: boolean}): boolean {
  if (inCode || !text) return false
  if (html && STRUCTURED.test(html)) return false
  return looksLikeMarkdown(text)
}
