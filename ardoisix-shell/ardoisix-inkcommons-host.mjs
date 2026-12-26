// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-inkcommons-host.mts by scripts/build-shell.ts: edit the source, not this file.
const LABELS = {
  Play: "Lire le tracé",
  Pause: "Mettre en pause",
  Reset: "Revenir au début",
  "Replay position": "Position du tracé",
  "Edit drawing": "Modifier le tracé",
  "More drawing actions": "Actions du dessin",
  "Remove from note": "Retirer de la note",
  "Remove from note and delete file": "Retirer de la note et supprimer le fichier",
  "Recorded timing": "Temps enregistré",
  "Stroke timing": "Temps de chaque trait ; pauses inconnues",
  "Approximate timing": "Temps approximatif",
  "Handwritten sketch": "Croquis",
  "This InkML sketch is empty.": "Ce croquis est vide."
};
export function inkCommonsLabel(text, translate = (french) => french) {
  const label = LABELS[text];
  if (label !== undefined)
    return translate(label);
  const timed = /^(.*), (Recorded timing|Stroke timing|Approximate timing)$/.exec(text);
  return timed?.[1] !== undefined && timed[2] !== undefined ? `${timed[1]}, ${translate(LABELS[timed[2]] ?? timed[2])}` : null;
}
const REPLACED = {
  saved: "Croquis enregistré.",
  conflict: "Le croquis a changé : aucune modification n’a été écrasée.",
  failed: "Impossible d’enregistrer le croquis."
};
const REMOVED = {
  conflict: "Le lien a changé.",
  failed: "Impossible de retirer ce croquis de la note."
};
const ALWAYS = {
  unlinked: "Copie du croquis enregistrée ; le lien de la note désigne toujours le fichier original.",
  emptied: "Le dessin serait vide. Le fichier original a été conservé.",
  unsupported: "Édition indisponible pour ce dessin. La source est conservée.",
  unknown: "Résultat incertain : vérifiez le croquis et la note."
};
const DELETED_LINK_KEPT = "Fichier supprimé ; le lien n’a pas pu être retiré de la note.";
export function createInkCommonsHost({
  linked,
  loaded,
  target,
  notePath,
  format,
  remove,
  deleteFile,
  reportResult,
  container,
  canReplace = true,
  readOnly = false
}) {
  const context = Object.freeze({ vaultId: "ardoisix", epoch: loaded.generation, noteId: notePath, noteRevision: null, selectionToken: null });
  let operation = "replace";
  let deleting = null, deleted = null, notice = null;
  const aborted = (options) => options?.signal?.aborted === true;
  async function validateContext(given, options) {
    if (aborted(options))
      return { status: "cancelled" };
    if (given !== context)
      return { status: "conflict" };
    try {
      return await linked.isCurrent({ generation: given.epoch }) ? { status: "valid" } : { status: "conflict" };
    } catch {
      return { status: "failed" };
    }
  }
  const host = {
    reportResult: (result) => reportResult?.(result),
    editorContainer: () => container(),
    validateContext,
    async readAttachment(given, _occurrence, options) {
      const valid = await validateContext(given, options);
      if (valid.status !== "valid")
        return valid;
      const now = await linked.load(target, notePath);
      if (aborted(options))
        return { status: "cancelled" };
      if (now?.kind === "refused")
        return { status: "conflict" };
      if (now?.kind !== "ready" || typeof now.path !== "string" || typeof now.source !== "string")
        return { status: "failed" };
      const kind = format(now.source);
      if (kind !== "inkml" && kind !== "svg")
        return { status: "failed" };
      return { status: "read", attachment: Object.freeze({ id: now.path, path: now.path, revision: now, format: kind }), content: now.source };
    },
    message(result) {
      const status = result?.status;
      if (notice && status === "failed") {
        const text = notice;
        notice = null;
        return text;
      }
      if (status === "removed") {
        if (result?.attachment === "trashed")
          return "Lien retiré et fichier supprimé.";
        return result?.reason === "failed" || result?.reason === "conflict" ? "Lien retiré ; le fichier n’a pas pu être supprimé." : null;
      }
      if (status === undefined)
        return null;
      const always = ALWAYS[status];
      if (always !== undefined)
        return always;
      return (operation === "remove" ? REMOVED : REPLACED)[status] ?? null;
    }
  };
  if (readOnly)
    return { host, context };
  if (canReplace)
    host.replaceAttachmentConditionally = async (given, input, options) => {
      operation = "replace";
      const valid = await validateContext(given, options);
      if (valid.status !== "valid")
        return valid;
      const attachment = input?.attachment;
      const saved = await linked.replace(attachment?.revision, input?.content);
      switch (saved?.kind) {
        case "saved":
          if (typeof saved.copy === "string") {
            return { status: "unlinked", reason: "cancelled", attachment: Object.freeze({ id: saved.copy, path: saved.copy, revision: null, format: input.format }) };
          }
          return { status: "saved", attachment: Object.freeze({ ...attachment, revision: null }) };
        case "conflict":
        case "refused":
          return { status: "conflict" };
        case "cancelled":
        case "unchanged":
          return { status: "cancelled" };
        case "failed":
          return { status: "unknown", path: attachment?.path };
        default:
          return { status: "failed" };
      }
    };
  if (typeof remove !== "function")
    return { host, context };
  host.removeReferenceConditionally = async (given, input, options) => {
    operation = "remove";
    const valid = await validateContext(given, options);
    if (valid.status !== "valid")
      return valid;
    const path = input?.attachment?.path;
    if (deleting !== null && deleting === path) {
      deleting = null;
      if (typeof deleteFile !== "function")
        return { status: "failed" };
      let kind;
      try {
        kind = await deleteFile(target, notePath);
      } catch {
        return { status: "failed" };
      }
      if (kind !== "deleted")
        return { status: "cancelled" };
      deleted = path;
      if (remove()?.ok !== true) {
        deleted = null;
        notice = DELETED_LINK_KEPT;
        return { status: "failed" };
      }
      return { status: "removed" };
    }
    return remove()?.ok === true ? { status: "removed" } : { status: "conflict" };
  };
  if (typeof deleteFile !== "function")
    return { host, context };
  host.confirm = async (given, request) => {
    const path = request?.attachment?.path;
    if (given !== context || request?.kind !== "delete-attachment" || typeof path !== "string")
      return false;
    deleting = path;
    return true;
  };
  host.trashAttachmentConditionally = async (given, attachment) => {
    if (given !== context || deleted === null || deleted !== attachment?.path)
      return { status: "failed" };
    deleted = null;
    return { status: "trashed" };
  };
  return { host, context };
}
