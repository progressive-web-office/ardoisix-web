// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-vault-panels-model.mts by scripts/build-shell.ts: edit the source, not this file.
import { foldMarks } from "./ardoisix-fold.mjs";
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
export function tagTree(tags) {
  const roots = new Map;
  const make = (name, tag) => ({ name, tag, count: 0, total: 0, children: new Map });
  for (const { name, count } of tags ?? []) {
    const parts = String(name).split("/").filter(Boolean);
    let level = roots;
    let node = null;
    parts.forEach((part, index) => {
      const key = part.toLowerCase();
      if (!level.has(key))
        level.set(key, make(part, parts.slice(0, index + 1).join("/")));
      const next = level.get(key);
      node = next;
      level = next.children;
    });
    if (node)
      node.count += Number(count) || 0;
  }
  const finish = (level) => [...level.values()].map((node) => {
    const children = finish(node.children);
    return { ...node, children, total: node.count + children.reduce((sum, child) => sum + child.total, 0) };
  }).sort((a, b) => collator.compare(a.name, b.name));
  return finish(roots);
}
export const MAX_SUMMARY_ITEMS = 1e4;
function byCodePoint(a, b) {
  const x = a[Symbol.iterator](), y = b[Symbol.iterator]();
  for (;; ) {
    const p = x.next(), q = y.next();
    if (p.done || q.done)
      return p.done === q.done ? 0 : p.done ? -1 : 1;
    const d = p.value.codePointAt(0) - q.value.codePointAt(0);
    if (d)
      return d;
  }
}
const byHostPath = (a, b) => byCodePoint(a.normalize("NFC").toLowerCase(), b.normalize("NFC").toLowerCase()) || byCodePoint(a, b);
export function summaryFromGraph(graph) {
  if (!graph)
    return null;
  const notes = (graph.nodes ?? []).filter((node) => node.kind === "note" && /\.md$/i.test(node.path)).sort((a, b) => byHostPath(a.path, b.path));
  const tags = new Map;
  for (const node of notes) {
    const seen = new Set;
    for (const tag of node.tags ?? []) {
      const key = String(tag).toLowerCase();
      if (seen.has(key))
        continue;
      seen.add(key);
      const entry = tags.get(key) ?? { name: String(tag), count: 0 };
      entry.count++;
      tags.set(key, entry);
    }
  }
  const ranked = [...tags.values()].sort((a, b) => b.count - a.count || byCodePoint(a.name.toLowerCase(), b.name.toLowerCase()) || byCodePoint(a.name, b.name));
  return { tags: ranked.slice(0, MAX_SUMMARY_ITEMS), properties: null, notes: notes.length, skipped: graph.skipped ?? 0 };
}
export function sortItems(items, order = "count") {
  const size = (item) => item.total ?? item.count ?? 0;
  const byName = (a, b) => collator.compare(a.name, b.name);
  return [...items].sort(order === "name" ? byName : order === "name-desc" ? (a, b) => byName(b, a) : (a, b) => size(b) - size(a) || byName(a, b));
}
export function filterNames(items, query) {
  const wanted = foldMarks(query).trim();
  return wanted ? items.filter((item) => foldMarks(item.name).includes(wanted)) : items;
}
export function notesWithTag(graph, tag) {
  const wanted = String(tag).toLowerCase();
  return (graph?.nodes ?? []).filter((node) => (node.tags ?? []).some((own) => {
    const lower = own.toLowerCase();
    return lower === wanted || lower.startsWith(`${wanted}/`);
  })).map((node) => node.path).sort(collator.compare);
}
export function outgoingLinks(graph, path) {
  if (!graph)
    return null;
  const nodes = graph.nodes ?? [];
  const from = nodes.findIndex((node) => node.path === path);
  const found = [];
  const files = [];
  const missing = [];
  if (from >= 0) {
    for (const [a, b] of graph.edges ?? []) {
      if (a !== from)
        continue;
      const { path: target, kind } = nodes[b];
      (kind === "missing" ? missing : kind === "attachment" ? files : found).push({ path: target, kind });
    }
  }
  const byPath = (a, b) => collator.compare(a.path, b.path);
  return { found: found.sort(byPath), files: files.sort(byPath), missing: missing.sort(byPath) };
}
export function cachedLoad(load) {
  let pending = null;
  return {
    get() {
      pending ??= Promise.resolve().then(load).catch(() => null).then((value) => {
        if (value === null || value === undefined)
          pending = null;
        return value ?? null;
      });
      return pending;
    },
    invalidate() {
      pending = null;
    }
  };
}
