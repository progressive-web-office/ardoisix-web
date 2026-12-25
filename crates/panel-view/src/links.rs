// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The outgoing links panel as one `manyui-document/1` document (WEB-015): the notes the
//! open note links to, then the vault files it embeds or links to, then the links that lead
//! nowhere, each under its section. The host computes the links and their order (the link
//! graph in the browser, the link index in the Ardoisix hosts); collapsed sections and the
//! window are the host's state.
use crate::tree::{document, number, path_label, Tree};
use manyui_core::{Align, Column, TreeRow};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Labels {
    link: String,
    count: String,
    found: String,
    files: String,
    missing: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Input {
    screen: String,
    revision: u64,
    title: String,
    labels: Labels,
    found: Vec<String>,
    files: Vec<String>,
    missing: Vec<String>,
    #[serde(default)]
    collapsed: Vec<String>,
    #[serde(default)]
    offset: u64,
    #[serde(default)]
    focused: Option<String>,
}

/// The item ID of a section row, `["section", "found" | "files" | "missing"]`.
pub fn section_item(section: &str) -> String {
    serde_json::json!(["section", section]).to_string()
}

/// The item ID of a link row, `[kind, path]`, `kind` being `note`, `file` or `missing`.
pub fn link_item(kind: &str, path: &str) -> String {
    serde_json::json!([kind, path]).to_string()
}

/// Build the document from the JSON input, or say why not.
pub fn links_document(input: &str) -> Result<String, String> {
    let input: Input = serde_json::from_str(input).map_err(|e| format!("input: {e}"))?;
    let sections = [
        ("found", "note", &input.labels.found, &input.found),
        ("files", "file", &input.labels.files, &input.files),
        ("missing", "missing", &input.labels.missing, &input.missing),
    ];
    let mut rows = Vec::new();
    for (section, kind, label, paths) in sections {
        if paths.is_empty() {
            continue;
        }
        let open = !input.collapsed.iter().any(|name| name == section);
        rows.push(TreeRow {
            id: section_item(section),
            depth: 0,
            expandable: true,
            expanded: open,
            cells: vec![label.clone(), number(paths.len() as u64)],
        });
        if open {
            rows.extend(paths.iter().map(|path| TreeRow {
                id: link_item(kind, path),
                depth: 1,
                expandable: false,
                expanded: false,
                cells: vec![path_label(path), String::new()],
            }));
        }
    }
    let tree = Tree {
        id: "links",
        columns: vec![
            Column { header: input.labels.link.clone(), align: Align::Start },
            Column { header: input.labels.count.clone(), align: Align::End },
        ],
        rows,
        offset: input.offset,
        focused: input.focused,
    };
    document(input.screen, input.title, input.revision, "links-panel", tree)
}
