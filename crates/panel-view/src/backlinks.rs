// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The incoming links panel as one `manyui-document/1` document (WEB-016): the notes that
//! link to the open note, each with the number of its lines citing it, unfolding to those
//! lines as plain text. The host finds the notes, their order and their lines (the Rust
//! side of the vault in every host); folded notes and the window are the host's state.
use crate::tree::{document, number, path_label, Tree};
use manyui_core::{Align, Column, TreeRow};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Labels {
    note: String,
    count: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Citing {
    path: String,
    lines: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    screen: String,
    revision: u64,
    title: String,
    labels: Labels,
    notes: Vec<Citing>,
    #[serde(default)]
    collapsed: Vec<String>,
    #[serde(default)]
    offset: u64,
    #[serde(default)]
    focused: Option<String>,
}

/// The item ID of the row of a note citing the open one, `["incoming", path]`.
pub fn incoming_item(path: &str) -> String {
    serde_json::json!(["incoming", path]).to_string()
}

/// The item ID of the row of its line `index` citing the open note, `["line", path, index]`.
pub fn citation_item(path: &str, index: usize) -> String {
    serde_json::json!(["line", path, index]).to_string()
}

/// Build the document from the JSON input, or say why not.
pub fn backlinks_document(input: &str) -> Result<String, String> {
    let input: Input = serde_json::from_str(input).map_err(|e| format!("input: {e}"))?;
    let mut rows = Vec::new();
    for note in &input.notes {
        let expandable = !note.lines.is_empty();
        let open = expandable && !input.collapsed.iter().any(|path| path == &note.path);
        rows.push(TreeRow {
            id: incoming_item(&note.path),
            depth: 0,
            expandable,
            expanded: open,
            cells: vec![path_label(&note.path), number(note.lines.len() as u64)],
        });
        if open {
            rows.extend(note.lines.iter().enumerate().map(|(index, line)| TreeRow {
                id: citation_item(&note.path, index),
                depth: 1,
                expandable: false,
                expanded: false,
                cells: vec![line.clone(), String::new()],
            }));
        }
    }
    let tree = Tree {
        id: "backlinks",
        columns: vec![
            Column { header: input.labels.note, align: Align::Start },
            Column { header: input.labels.count, align: Align::End },
        ],
        rows,
        offset: input.offset,
        focused: input.focused,
    };
    document(input.screen, input.title, input.revision, "backlinks-panel", tree)
}
