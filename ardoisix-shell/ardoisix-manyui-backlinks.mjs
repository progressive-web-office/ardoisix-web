// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The experimental ManyUI incoming links panel (WEB-016): the notes citing the open note,
// in the order the host found them, each unfolding to its lines citing it as plain text.
// Activating a note or a line opens the note; the expander folds it. The panel keeps its
// own state (folded notes, window, focus) and starts again for another note.
// Generated from ardoisix-manyui-backlinks.mts by scripts/build-shell.ts: edit the source, not this file.
export function backlinksInput(found, state) {
  return {
    title: "Liens entrants",
    labels: { note: "Note", count: "Lignes" },
    notes: found.map((note) => ({ path: note.path, lines: note.contexts })),
    collapsed: [...state.collapsed],
    offset: state.offset,
    focused: state.focused
  };
}
export function createManyUIBacklinks(deps) {
  const state = { collapsed: new Set, offset: 0, focused: null };
  let shown = null;
  const redraw = () => {
    if (shown)
      draw(shown.slot, shown.path, shown.found);
  };
  const panel = deps.panel({
    screen: "ardoisix-backlinks",
    name: "incoming links",
    host: deps.host,
    load: () => deps.load(),
    pick: (loaded) => loaded.buildBacklinks,
    options: { activateOn: "click", showTitle: false, density: "compact" },
    onItem(action, item, raw) {
      state.focused = raw;
      const [kind, path] = item;
      if (typeof path !== "string")
        return;
      if (action === "activate" && (kind === "incoming" || kind === "line"))
        deps.open(path);
      else if (action === "toggle" && kind === "incoming") {
        if (!state.collapsed.delete(path))
          state.collapsed.add(path);
        redraw();
      }
    },
    onNeed(first) {
      state.offset = first;
      redraw();
    },
    ...deps.warn ? { warn: deps.warn } : {}
  });
  function draw(slot, path, found) {
    if (shown?.path !== path)
      Object.assign(state, { collapsed: new Set, offset: 0, focused: null });
    shown = { slot, path, found };
    return panel.draw(slot, backlinksInput(found, state));
  }
  return { draw, close: () => {
    shown = null;
    panel.close();
  } };
}
