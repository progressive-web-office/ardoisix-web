// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The ManyUI documents of Ardoisix side panels: tags (WEB-013), outgoing links (WEB-015)
//! and incoming links (WEB-016).
mod collate;
mod model;

pub use collate::compare;
pub use model::{filter_names, normalize, notes_with_tag, sort_items, sort_tree, tag_tree, Node, Order, Tag, TagNode};
mod backlinks;
mod document;
mod links;
mod tree;

pub use backlinks::{backlinks_document, citation_item, incoming_item};
pub use document::{note_item, tag_item, tags_document};
pub use links::{link_item, links_document, section_item};
#[cfg(target_arch = "wasm32")]
mod wasm;
