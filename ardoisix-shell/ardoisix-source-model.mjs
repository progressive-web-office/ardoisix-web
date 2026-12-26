// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-source-model.mts by scripts/build-shell.ts: edit the source, not this file.
const FORMATS = { md: "Markdown", canvas: "JSON", base: "YAML", inkml: "InkML", svg: "SVG" };
export function sourceFormat(path) {
  const extension = /\.([^./]+)$/.exec(String(path ?? ""))?.[1]?.toLowerCase();
  return extension === undefined ? "Markdown" : FORMATS[extension] ?? "Texte";
}
