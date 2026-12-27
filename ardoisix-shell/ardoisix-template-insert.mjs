// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Insert a template into the open note: a note of the vault chosen by the user, its text
// at the caret, parsed as Markdown by the editor, its properties joining those of the note
// without replacing any. The host gives the editor, the notes, the reading, the choice and
// the filling of the template's fields.
// Generated from ardoisix-template-insert.mts by scripts/build-shell.ts: edit the source, not this file.
import { propertyKeys, templateInsertion } from "./ardoisix-template-model.mjs";
const JOINER = "⁠";
const BLOCK_START = /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>|```|~~~|\||\$\$)/;
const MARKDOWN = /\.(md|markdown)$/i;
const nameOf = (path) => path.split("/").at(-1)?.replace(MARKDOWN, "") ?? "";
export async function applyTemplate(editor, filled) {
  const doc = editor.doc ?? (editor.doc = {});
  const extra = typeof doc.extras?.["frontMatter"] === "string" ? doc.extras["frontMatter"] : "";
  const present = [...Object.keys(doc.meta ?? {}), ...propertyKeys(extra)];
  const { properties, body } = templateInsertion(filled, present);
  if (properties) {
    doc.extras = { ...doc.extras, frontMatter: (extra && !extra.endsWith(`
`) ? `${extra}
` : extra) + properties };
    editor.renderFurniture?.();
    editor.changed?.();
  }
  if (body.trim()) {
    const view = editor.view;
    const from = view?.state.selection.from ?? 0;
    const joined = !!view && BLOCK_START.test(body);
    await editor.insertSnippetBody(joined ? `${JOINER}

${body}` : body);
    if (view && joined && view.state.doc.textBetween(from, from + 1) === JOINER)
      view.dispatch(view.state.tr.delete(from, from + 1));
  }
  editor.focus?.();
}
export async function insertTemplate(host) {
  const refuse = (text) => {
    host.say(host.translate(text));
    return "refused";
  };
  const editor = host.editor();
  if (!editor)
    return refuse("Ouvrez une note pour y insérer un modèle.");
  if (editor.readOnly)
    return refuse("Cette note est en lecture seule.");
  const current = host.current() ?? "";
  const path = await host.choose(host.notes().filter((note) => note !== current && MARKDOWN.test(note)));
  if (!path)
    return "cancelled";
  try {
    const source = await host.read(path);
    if (source === null)
      return refuse("Lecture du modèle impossible.");
    if (host.editor() !== editor || (host.current() ?? "") !== current)
      return refuse("La note ouverte a changé.");
    await applyTemplate(editor, host.fill(source, nameOf(current)));
    return "inserted";
  } catch {
    return refuse("Insertion du modèle impossible.");
  }
}
