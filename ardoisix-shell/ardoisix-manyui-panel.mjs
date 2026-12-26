// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
// One side panel drawn by ManyUI (WEB-013, WEB-015, WEB-016): it mounts the component once in its
// host element, draws each input as a new revision of its screen, passes on only the
// intents of the revision shown, and says once why it gives the usual panel back.
// Generated from ardoisix-manyui-panel.mts by scripts/build-shell.ts: edit the source, not this file.
export function createManyUIPanel(deps) {
  const warn = deps.warn ?? ((message) => console.warn(message));
  const said = new Set;
  let revision = 0;
  let component = null;
  let refusal = null;
  const fallback = (reason) => {
    if (!said.has(reason)) {
      said.add(reason);
      warn(`ManyUI ${deps.name} panel: ${reason}; showing the usual panel.`);
    }
    return false;
  };
  const close = () => {
    component?.unmount();
    component = null;
  };
  function onIntent(event) {
    if (event?.type !== "item" || event.screen_id !== deps.screen)
      return;
    if (event.revision !== undefined && event.revision !== revision)
      return;
    const action = event.action ?? {};
    if (action.type === "need" && typeof action.first === "number") {
      deps.onNeed(action.first);
      return;
    }
    if (typeof action.type !== "string" || typeof action.item !== "string")
      return;
    let item;
    try {
      item = JSON.parse(action.item);
    } catch {
      return;
    }
    if (Array.isArray(item))
      deps.onItem(action.type, item, action.item);
  }
  async function draw(slot, input) {
    const loaded = await deps.load();
    if (!loaded.ok)
      return fallback(loaded.reason);
    let doc;
    try {
      doc = deps.pick(loaded)({ ...input, screen: deps.screen, revision: ++revision });
    } catch (error) {
      return fallback(error instanceof Error ? error.message : String(error));
    }
    component ??= loaded.mount(deps.host, {
      ...deps.options,
      manyui: loaded.manyui,
      onIntent: (event) => onIntent(event),
      onError: (refused) => {
        refusal = refused;
      }
    });
    if (!component.render(doc)) {
      close();
      return fallback(`the component refused the document (${refusal?.code ?? "no code"})`);
    }
    if (!slot.contains(deps.host))
      slot.replaceChildren(deps.host);
    return true;
  }
  return { draw, close };
}
