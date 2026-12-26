// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-canvas-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const NEW_CANVAS = `{
  "nodes": [],
  "edges": []
}
`;
export const isCanvasFile = (path) => /\.canvas$/i.test(String(path ?? ""));
export function freeCanvasPath(paths) {
  const taken = new Set([...paths].map((path) => String(path).toLowerCase()));
  let path = "Sans titre.canvas";
  for (let index = 2;taken.has(path.toLowerCase()); index++)
    path = `Sans titre ${index}.canvas`;
  return path;
}
function normalise(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (!part || part === ".")
      continue;
    if (part === "..") {
      if (!parts.length)
        return null;
      parts.pop();
    } else
      parts.push(part);
  }
  return parts.join("/");
}
export function canvasTarget(from, href, notes) {
  let target = (String(href ?? "").split("#")[0] ?? "").trim();
  try {
    target = decodeURI(target);
  } catch {
    return null;
  }
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target))
    return null;
  const known = new Map([...notes].map((path) => [String(path).toLowerCase(), String(path)]));
  const find = (path) => path === null ? undefined : known.get(path.toLowerCase()) ?? known.get(`${path}.md`.toLowerCase());
  const folder = String(from ?? "").split("/").slice(0, -1).join("/");
  const relative = target.startsWith("/") ? null : normalise(folder ? `${folder}/${target}` : target);
  const found = find(relative) ?? find(normalise(target));
  if (found)
    return found;
  const name = (target.split("/").at(-1) ?? "").toLowerCase();
  const byName = [...known.entries()].filter(([lower]) => [name, `${name}.md`].some((wanted) => lower === wanted || lower.endsWith(`/${wanted}`))).map(([, path]) => path).sort((a, b) => a.length - b.length || a.localeCompare(b));
  return byName[0] ?? null;
}
