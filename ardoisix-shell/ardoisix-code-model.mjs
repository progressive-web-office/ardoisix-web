// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-code-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const LANGUAGES = new Set(`
  bash c clojure cmake cpp c++ csharp c# css csv dart diff dockerfile elixir elm erlang
  fish fortran fsharp f# glsl go graphql groovy haskell html ini java javascript js json
  json5 jsx julia kotlin latex less lisp lua makefile markdown md matlab mermaid nginx nim
  nix objc ocaml octave perl php plaintext powershell ps1 protobuf python py r racket
  regex ruby rb rust rs sass scala scheme scss sh shell sql svelte swift tex text toml ts
  tsx typescript txt vb verilog vhdl vue wasm xml yaml yml zig zsh
`.trim().split(/\s+/));
const WORD = /^[A-Za-z0-9_+#.-]{1,40}$/;
export function fenceOpening(text) {
  const match = /^ {0,3}(?:`{3,}|~{3,})[ \t]*([^\s`{}]*)[ \t]*$/.exec(text);
  if (!match)
    return null;
  const word = match[1] ?? "";
  return { language: word && WORD.test(word) ? word : null };
}
export function languageLine(text) {
  const word = text.trim();
  return WORD.test(word) && LANGUAGES.has(word.toLowerCase()) ? word : null;
}
export function languageChoices(text) {
  const query = text.trim().toLowerCase();
  const all = [...LANGUAGES].sort();
  if (!query)
    return all;
  const starts = all.filter((name) => name.startsWith(query));
  const contains = all.filter((name) => !name.startsWith(query) && name.includes(query));
  return [...starts.filter((name) => name === query), ...starts.filter((name) => name !== query), ...contains];
}
export function validLanguage(text) {
  const word = text.trim();
  if (!word)
    return null;
  return WORD.test(word) ? word : undefined;
}
const BLOCK = /^ {0,3}(?:`{3,}|~{3,}|#{1,6}[ \t]|>|[-*+][ \t]|\d{1,9}[.)][ \t]|\|.*\|[ \t]*$)/m;
const INLINE = /\*\*\S(?:.*?\S)?\*\*|__\S(?:.*?\S)?__|\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\([^)\s]+\)|`[^`\n]+`/;
export function looksLikeMarkdown(text) {
  if (/^﻿?---[ \t]*\r?\n/.test(text))
    return false;
  return BLOCK.test(text) || INLINE.test(text);
}
const STRUCTURED = /<(?:p|h[1-6]|ul|ol|li|pre|table|blockquote)\b/i;
export function shouldConvertPaste({ text, html, inCode }) {
  if (inCode || !text)
    return false;
  if (html && STRUCTURED.test(html))
    return false;
  return looksLikeMarkdown(text);
}
