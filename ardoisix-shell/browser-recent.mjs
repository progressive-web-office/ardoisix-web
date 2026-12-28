// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// WEB-020: the notes of the vault edited last, for the start page, the tab chooser and the
// settings of the browser notebook. The host keeps them in the vault settings and records
// each edit itself, in the same write as the note; this reads them and changes the number
// offered or clears them.
// Generated from browser-recent.mts by scripts/build-shell.ts: edit the source, not this file.
import { recentNotes } from "./ardoisix-recent-model.mjs";
const DEFAULT_COUNT = 20;
export function browserRecent({ host, notes }) {
  const kept = typeof host.vaultSettings === "function";
  function settings() {
    try {
      const value = kept ? host.vaultSettings?.() : undefined;
      return value !== null && typeof value === "object" ? value : {};
    } catch {
      return {};
    }
  }
  const count = () => {
    const value = settings().recentCount;
    return typeof value === "number" && Number.isInteger(value) ? value : DEFAULT_COUNT;
  };
  async function save(patch) {
    if (typeof host.setVaultSettings !== "function")
      return false;
    try {
      const result = await host.setVaultSettings(patch);
      return result?.kind === "saved";
    } catch {
      return false;
    }
  }
  return {
    kept,
    list: () => kept ? recentNotes(settings().recentNotes, notes(), count()) : [],
    count,
    setCount: (recentCount) => save({ recentCount }),
    clear: () => save({ recentNotes: [] })
  };
}
