// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// Generated from ardoisix-phone-model.mts by scripts/build-shell.ts: edit the source, not this file.
export const PHONE_QUERY = "(max-width: 700px)";
const NEAR_TOP = 24;
const MOVEMENT = 12;
export function barsAfterScroll(hidden, { top, delta }) {
  if (top < NEAR_TOP)
    return false;
  if (delta > MOVEMENT)
    return true;
  if (delta < -MOVEMENT)
    return false;
  return hidden;
}
const KEYBOARD = 150;
export function keyboardOf({ tallest, inner, height, top }) {
  const offset = Math.max(0, Math.round(top));
  const covered = Math.max(0, Math.round(inner - height - offset));
  return { top: offset, covered, shown: covered > 0 || offset > 0 || tallest - height >= KEYBOARD };
}
export function keyboardHeight({ tallest, height }) {
  const lost = Math.round(tallest - height);
  return lost >= KEYBOARD ? lost : 0;
}
export function panelHeight(keyboard, visible) {
  return keyboard > 0 ? keyboard : Math.round(visible * 0.4);
}
export function tabsLabel(count, t) {
  return count === 1 ? t("1 onglet ouvert") : t("{0} onglets ouverts", [count]);
}
const ROUTINE_STATUSES = [
  "Enregistré dans le coffre",
  "Enregistré en mémoire",
  "Brouillon non enregistré",
  "Brouillon en mémoire",
  "Sauvegarde en cours",
  "Modifications en cours",
  "Autres modifications à enregistrer"
];
export function noticeOf(text, t) {
  const status = String(text ?? "").trim();
  if (!status)
    return null;
  return ROUTINE_STATUSES.some((routine) => routine === status || t(routine) === status) ? null : status;
}
const SHORT_LABELS = Object.freeze({
  search: "Rechercher",
  today: "Note du jour",
  events: "Événements",
  graph: "Graphe",
  newNote: "Nouvelle note",
  template: "Modèle",
  palette: "Commandes",
  left: "Panneau gauche",
  right: "Panneau droit",
  lock: "Verrouiller",
  close: "Changer de coffre",
  settings: "Paramètres"
});
export function shortLabel(id, label) {
  return Object.hasOwn(SHORT_LABELS, id) ? SHORT_LABELS[id] : label;
}
export const EDGE = 48;
const SWIPE = 56;
export function sideSwipe(start, end, width, open = {}) {
  const across = end.x - start.x;
  if (Math.abs(across) < SWIPE || Math.abs(across) < 1.5 * Math.abs(end.y - start.y))
    return null;
  if (!open.left && !open.right) {
    if (start.x <= EDGE && across > 0)
      return { side: "left", open: true };
    if (start.x >= width - EDGE && across < 0)
      return { side: "right", open: true };
    return null;
  }
  if (open.left && start.inside === "left" && across < 0)
    return { side: "left", open: false };
  if (open.right && start.inside === "right" && across > 0)
    return { side: "right", open: false };
  return null;
}
