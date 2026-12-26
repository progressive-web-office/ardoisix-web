// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-note-title-model.mts by scripts/build-shell.ts: edit the source, not this file.
export function titleOf(path) {
  return (String(path).split("/").at(-1) ?? "").replace(/\.(md|markdown)$/i, "");
}
const folderOf = (path) => String(path).split("/").slice(0, -1).join("/");
export function titleChange(path, typed) {
  const text = String(typed ?? "").trim();
  if (!text.includes("/"))
    return text && text !== titleOf(path) ? { kind: "rename", name: text } : null;
  const parts = text.replace(/^\//, "").split("/").map((part) => part.trim());
  const name = parts.pop();
  if (!name || parts.some((part) => !part || part === "." || part === "..") || name === "." || name === "..")
    return null;
  const folder = parts.join("/");
  if (folder === folderOf(path))
    return name !== titleOf(path) ? { kind: "rename", name } : null;
  return { kind: "move", folder, name };
}
export function placeOf(path) {
  return String(path).replace(/\.(md|markdown)$/i, "");
}
export function renameArgument(change) {
  if (change?.kind === "rename")
    return change.name;
  if (change?.kind === "move")
    return change.folder ? `${change.folder}/${change.name}` : `/${change.name}`;
  return null;
}
export function placeChange(path, typed) {
  const text = String(typed ?? "").trim();
  return text ? titleChange(path, text.includes("/") ? text : `/${text}`) : null;
}
