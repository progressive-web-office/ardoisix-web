// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// The dialog choosing a template to insert: the shared note picker, opened at once, the
// notes of the templates folder first.
// Generated from ardoisix-template-dialog.mts by scripts/build-shell.ts: edit the source, not this file.
export function templateChooser({ createNotePicker, translate: t, folder, document = globalThis.document }) {
  return (notes) => new Promise((resolve) => {
    let chosen = null;
    const dialog = document.createElement("dialog");
    dialog.className = "ardoisix-template-dialog";
    dialog.setAttribute("aria-label", t("Insérer un modèle"));
    const heading = document.createElement("h2");
    heading.textContent = t("Insérer un modèle");
    const help = document.createElement("p");
    help.textContent = t("Son texte va au curseur, ses champs remplis ; ses propriétés absentes de la note y sont ajoutées.");
    const picker = createNotePicker({
      id: "ardoisix-template-choice",
      value: () => "",
      notes: () => [...notes],
      choose: (path) => {
        chosen = path || null;
        dialog.close();
      },
      none: t("Annuler"),
      templatesFirst: () => folder() || true
    });
    dialog.append(heading, help, picker.element);
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(chosen);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    picker.element.querySelector("button")?.click();
  });
}
