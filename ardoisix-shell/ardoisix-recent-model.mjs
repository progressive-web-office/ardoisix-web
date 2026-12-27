// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Notes edited last in a vault, kept in its settings (encrypted with an encrypted vault):
// the latest first, each once, within the limits the settings accept. Pure functions.
// Generated from ardoisix-recent-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const MAX_RECENT = 100;
const MAX_RECENT_CHARS = 24000;
function bounded(list) {
  const kept = [];
  let size = 0;
  for (const path of list) {
    size += path.length + 3;
    if (kept.length === MAX_RECENT || size > MAX_RECENT_CHARS)
      break;
    kept.push(path);
  }
  return kept;
}
const listOf = (list) => Array.isArray(list) ? list.filter((path) => typeof path === "string") : [];
export function recordRecent(list, path) {
  return bounded([path, ...listOf(list).filter((other) => other !== path)]);
}
export function renameRecent(list, from, to) {
  const current = listOf(list);
  if (!current.includes(from))
    return current;
  return bounded([...new Set(current.map((path) => path === from ? to : path))]);
}
export function forgetRecent(list, path) {
  return listOf(list).filter((other) => other !== path);
}
export function recentNotes(list, existing, count) {
  const present = new Set(existing);
  return listOf(list).filter((path) => present.has(path)).slice(0, Math.max(0, count | 0));
}
