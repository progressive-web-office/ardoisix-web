// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-017: linked InkML drawings of a browser vault shown by the shared InkCommons preview.
// Generated from browser-inkcommons.mts by scripts/build-shell.ts: edit the source, not this file.
import { mountInkCommonsPreview } from "./ardoisix-inkcommons.mjs";
export function askDelete(translate, document = globalThis.document) {
  return (name) => new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "ardoisix-inkcommons-confirm";
    dialog.setAttribute("aria-label", translate("Supprimer le fichier"));
    const text = document.createElement("p");
    text.textContent = translate("Supprimer définitivement « {0} » du coffre ? Le lien sera retiré de cette note ; les liens des autres notes seront conservés.", [name]);
    const actions = document.createElement("div");
    actions.className = "dialog-actions";
    const answer = (value) => () => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    const cancel = Object.assign(document.createElement("button"), { type: "button", textContent: translate("Annuler") });
    const agree = Object.assign(document.createElement("button"), { type: "button", textContent: translate("Supprimer le fichier"), className: "primary danger" });
    cancel.addEventListener("click", answer(false));
    agree.addEventListener("click", answer(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      answer(false)();
    });
    actions.append(cancel, agree);
    dialog.append(text, actions);
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
export function createBrowserInkCommons({
  format,
  vault,
  shell,
  active,
  say,
  translate,
  confirm,
  copy,
  deleted,
  mount = mountInkCommonsPreview
}) {
  return async ({ holder, path, href, id, read, remove, valid, open, edit }) => {
    const current = async () => {
      if (!valid())
        return null;
      const now = await vault.read(id);
      return now.kind === "opened" && now.noteId === id ? now : null;
    };
    const ready = (now) => ({ kind: "ready", path, source: now.source ?? "", generation: String(now.revision) });
    const linked = {
      isCurrent: async (given) => String((await current())?.revision) === given?.generation,
      load: async () => {
        const now = await current();
        return now ? ready(now) : { kind: "refused" };
      },
      replace: async () => ({ kind: "refused" })
    };
    const deleteFile = typeof vault.deleteDrawingFile === "function" && remove ? async () => {
      const now = await current();
      if (!now || !await confirm(path.split("/").at(-1) ?? path))
        return "cancelled";
      const result = await shell().run("delete", path, { noteId: id, baseRevision: now.revision });
      if (!result.ok) {
        say(translate("Impossible de supprimer le fichier."));
        return "failed";
      }
      deleted(path, holder);
      return "deleted";
    } : undefined;
    const actions = [{ label: "Ouvrir", run: open }, { label: "Copier l’adresse", run: async () => {
      try {
        await copy(href);
      } catch {
        say(translate("Action refusée."));
      }
    } }];
    const mounted = await mount({
      holder,
      loaded: ready(read),
      target: href,
      notePath: shell().current?.() ?? "",
      linked,
      format,
      canReplace: false,
      edit: async () => ({ status: "cancelled" }),
      remove,
      deleteFile,
      say: (text) => {
        if (active())
          say(text);
      },
      translate,
      readOnly: false,
      actions,
      otherEdit: { label: "Modifier le tracé", run: edit }
    });
    return mounted !== null;
  };
}
