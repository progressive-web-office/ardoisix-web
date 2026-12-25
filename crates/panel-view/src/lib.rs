// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The ManyUI documents of Ardoisix side panels (WEB-013).
mod collate;
mod model;

pub use collate::compare;
pub use model::{filter_names, normalize, notes_with_tag, sort_items, sort_tree, tag_tree, Node, Order, Tag, TagNode};
mod document;

pub use document::{note_item, tag_item, tags_document};
#[cfg(target_arch = "wasm32")]
mod wasm;
