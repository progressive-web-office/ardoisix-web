// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Template of new notes: a note of the vault, chosen in the settings, whose text starts
// every note created from the interface. A wrapper over the notebook host; the filling of
// the template's fields is given to it.
// Generated from ardoisix-new-note.mts by scripts/build-shell.ts: edit the source, not this file.
const nameOf = (path) => path.split("/").at(-1)?.replace(/\.(md|markdown)$/i, "") ?? "";
const isOpened = (value) => value?.kind === "opened" && typeof value.source === "string";
const isCreated = (value) => value?.kind === "created" && typeof value.noteId === "string";
export function withNewNoteTemplate(host, { template, folder = () => "", fill }) {
  async function filled(result) {
    const path = template();
    if (!isCreated(result) || !path)
      return result;
    if (result.path?.toLowerCase() === path.toLowerCase())
      return result;
    try {
      const source = (await host.list()).find((note) => note.path.toLowerCase() === path.toLowerCase());
      const model = source && await host.read(source.noteId);
      const created = await host.read(result.noteId);
      if (!isOpened(model) || !isOpened(created) || created.source !== "")
        return result;
      const saved = await host.write({
        noteId: result.noteId,
        baseRevision: created.revision,
        source: fill(model.source, nameOf(result.path ?? created.path ?? ""))
      });
      return saved?.kind === "saved" ? { ...result, revision: saved.revision } : result;
    } catch {
      return result;
    }
  }
  const { create, createAt } = host;
  return {
    ...host,
    ...create ? { create: async (title) => {
      const into = String(folder() ?? "").split("/").map((part) => part.trim()).filter(Boolean).join("/");
      return filled(await (into && createAt ? createAt.call(host, `${into}/${String(title).trim()}.md`) : create.call(host, title)));
    } } : {},
    ...createAt ? { createAt: async (path) => filled(await createAt.call(host, path)) } : {}
  };
}
