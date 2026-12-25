// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The tags panel as one `manyui-document/1` document (WEB-013): the nested tags as a tree
//! with their note counts in a column, the notes of the tags the user showed below them.
//! Expansion, the tags shown, the order, the filter and the window are the host's state:
//! each change is a new input and a new revision.
use crate::model::{filter_names, sort_tree, tag_tree, Order, Tag, TagNode};
use crate::tree::{document, number, path_label, Tree};
use manyui_core::{Align, Column, TreeRow};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};

#[derive(Deserialize)]
struct Labels {
    tag: String,
    notes: String,
}

#[derive(Deserialize)]
struct Shown {
    tag: String,
    #[serde(default)]
    notes: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Input {
    screen: String,
    revision: u64,
    title: String,
    labels: Labels,
    tags: Vec<Tag>,
    #[serde(default)]
    order: Order,
    #[serde(default)]
    query: String,
    #[serde(default)]
    expanded: Vec<String>,
    #[serde(default)]
    shown: Vec<Shown>,
    #[serde(default)]
    offset: u64,
    #[serde(default)]
    focused: Option<String>,
}

/// The item ID of a tag row, `["tag", tag]`, and of a note row, `["note", tag, path]`.
pub fn tag_item(tag: &str) -> String {
    serde_json::json!(["tag", tag]).to_string()
}

pub fn note_item(tag: &str, path: &str) -> String {
    serde_json::json!(["note", tag, path]).to_string()
}

struct Rows<'a> {
    expanded: HashSet<&'a str>,
    shown: HashMap<&'a str, &'a [String]>,
    rows: Vec<TreeRow>,
}

impl Rows<'_> {
    fn push(&mut self, node: &TagNode, depth: usize, nested: bool) {
        let notes = self.shown.get(node.tag.as_str()).copied();
        let open_children = nested && !node.children.is_empty() && self.expanded.contains(node.tag.as_str());
        let label = if nested { &node.name } else { &node.tag };
        self.rows.push(TreeRow {
            id: tag_item(&node.tag),
            depth,
            expandable: (nested && !node.children.is_empty()) || notes.is_some(),
            expanded: open_children || notes.is_some(),
            cells: vec![format!("#{label}"), number(node.total)],
        });
        for path in notes.unwrap_or_default() {
            self.rows.push(TreeRow {
                id: note_item(&node.tag, path),
                depth: depth + 1,
                expandable: false,
                expanded: false,
                cells: vec![path_label(path), String::new()],
            });
        }
        if open_children {
            for child in &node.children {
                self.push(child, depth + 1, true);
            }
        }
    }
}

/// Build the document from the JSON input, or say why not.
pub fn tags_document(input: &str) -> Result<String, String> {
    let input: Input = serde_json::from_str(input).map_err(|e| format!("input: {e}"))?;
    let query = input.query.trim();
    let nodes = if query.is_empty() { sort_tree(tag_tree(&input.tags), input.order) } else { filter_names(&input.tags, query, input.order) };
    let mut rows = Rows {
        expanded: input.expanded.iter().map(String::as_str).collect(),
        shown: input.shown.iter().map(|s| (s.tag.as_str(), s.notes.as_slice())).collect(),
        rows: Vec::new(),
    };
    for node in &nodes {
        rows.push(node, 0, query.is_empty());
    }
    let tree = Tree {
        id: "tags",
        columns: vec![
            Column { header: input.labels.tag, align: Align::Start },
            Column { header: input.labels.notes, align: Align::End },
        ],
        rows: rows.rows,
        offset: input.offset,
        focused: input.focused,
    };
    document(input.screen, input.title, input.revision, "tags-panel", tree)
}
