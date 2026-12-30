// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The outline panel of the open note (WEB-022), docked as `outline` (**Plan de la note**):
// the headings of the note shown in the active pane, in visual, Markdown and reading modes.
// Selecting a heading scrolls the note to it; in Markdown mode the caret goes to its line.
// The host gives the active pane and what to watch; the styles are in `ardoisix-dock.css`.
// Generated from ardoisix-outline.mts by scripts/build-shell.ts: edit the source, not this file.
import { headingIndents, lineOf, markdownHeadings, outlineMessage, sameHeadings } from "./ardoisix-outline-model.mjs";
export function activePaneIn(root) {
  return root.querySelector(".dock-group.dock-active .note-pane") ?? root.querySelector("#view .note-pane");
}
export function watchWorkspace(workspace, document = globalThis.document) {
  return (changed) => {
    const observer = new MutationObserver(changed);
    observer.observe(workspace, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-mode", "class"] });
    document.addEventListener("input", changed, true);
    document.addEventListener("focusin", changed, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("input", changed, true);
      document.removeEventListener("focusin", changed, true);
    };
  };
}
export function headingsOf(pane) {
  if (!pane)
    return null;
  const source = pane.querySelector("textarea.note-source");
  if (source && pane.dataset.mode === "code")
    return { headings: markdownHeadings(source.value), source };
  const root = pane.querySelector(".ProseMirror") ?? pane.querySelector(".note-reading");
  if (!root)
    return { headings: [] };
  return { headings: [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((node) => !node.classList.contains("note-file-title") && node.textContent?.trim()).map((node) => ({ level: Number(node.tagName[1]), text: node.textContent.trim(), node })) };
}
const later = (run) => {
  const timer = setTimeout(run, 150);
  return () => clearTimeout(timer);
};
function sourceLineHeight(source) {
  return parseFloat(getComputedStyle(source).lineHeight) || 24;
}
export function createOutline({ activePane, watch, document = globalThis.document, schedule = later, lineHeight = sourceLineHeight }) {
  const element = (tag, className = "") => Object.assign(document.createElement(tag), { className });
  const list = element("ol", "ardoisix-outline-list");
  const empty = element("p", "ardoisix-panel-empty");
  const node = element("div", "ardoisix-outline");
  node.id = "ardoisix-outline";
  node.append(list, empty);
  let found = null, alive = true, cancel = null;
  function go(index, selected) {
    if (!alive)
      return;
    cancel?.();
    cancel = null;
    refresh();
    const heading = found?.headings[index];
    if (!heading || heading.level !== selected.level || heading.text !== selected.text)
      return;
    if (heading.node)
      heading.node.scrollIntoView({ block: "start", behavior: "smooth" });
    else if (found?.source && heading.offset !== undefined) {
      const source = found.source;
      source.focus();
      source.setSelectionRange(heading.offset, heading.offset);
      source.scrollTop = lineOf(source.value, heading.offset) * lineHeight(source);
    }
  }
  function refresh() {
    if (!alive)
      return;
    const shown = headingsOf(activePane());
    const headings = shown?.headings ?? [];
    const same = found !== null && sameHeadings(found.headings, headings);
    found = shown ?? { headings: [] };
    if (!same) {
      const indents = headingIndents(headings);
      list.replaceChildren(...headings.map((heading, index) => {
        const button = element("button");
        button.type = "button";
        button.textContent = heading.text;
        button.style.paddingInlineStart = `${(5 + indents[index] * 9) / 10}rem`;
        button.addEventListener("click", () => go(index, heading));
        const item = element("li");
        item.dataset.level = String(heading.level);
        item.append(button);
        return item;
      }));
    }
    const message = outlineMessage(shown !== null, headings.length);
    empty.hidden = !message;
    if (empty.textContent !== message)
      empty.textContent = message;
  }
  const changed = () => {
    cancel?.();
    cancel = schedule(() => {
      cancel = null;
      refresh();
    });
  };
  const stop = watch(changed);
  refresh();
  return {
    element: node,
    refresh,
    dispose() {
      if (!alive)
        return;
      alive = false;
      cancel?.();
      stop();
    }
  };
}
