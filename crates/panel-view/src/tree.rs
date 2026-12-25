// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the panel documents share: labels, the window over a long tree, and the document
//! around one tree.
use manyui_core::{Column, Document, TreeRow, Widget, Window, WINDOW_ROWS};

/// `1 234`, as `toLocaleString('fr-FR')` writes it.
pub(crate) fn number(value: u64) -> String {
    let digits = value.to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push('\u{202f}');
        }
        out.push(c);
    }
    out
}

/// A note or file as the panels list it: its name (a note without `.md`), then its folder.
pub(crate) fn path_label(path: &str) -> String {
    let (folder, file) = path.rsplit_once('/').unwrap_or(("", path));
    let name = file.strip_suffix(".md").or_else(|| file.strip_suffix(".MD")).unwrap_or(file);
    if folder.is_empty() { name.to_owned() } else { format!("{name} — {folder}") }
}

/// A tree of rows, windowed from `offset` when longer than ManyUI holds.
pub(crate) struct Tree {
    pub id: &'static str,
    pub columns: Vec<Column>,
    pub rows: Vec<TreeRow>,
    pub offset: u64,
    pub focused: Option<String>,
}

impl Tree {
    fn widget(self) -> Widget {
        let mut rows = self.rows;
        let total = rows.len();
        let mut ancestors = Vec::new();
        let window = (total > WINDOW_ROWS).then(|| {
            let offset = (self.offset as usize).min(total - WINDOW_ROWS);
            // The labels of the first held row's ancestors, outermost first, for a path header.
            let mut depth = rows[offset].depth;
            for row in rows[..offset].iter().rev() {
                if depth == 0 {
                    break;
                }
                if row.depth == depth - 1 {
                    ancestors.push(row.cells[0].clone());
                    depth = row.depth;
                }
            }
            ancestors.reverse();
            rows = rows.split_off(offset);
            rows.truncate(WINDOW_ROWS);
            Window { offset: offset as u64, total: total as u64 }
        });
        let focused = self.focused.filter(|id| rows.iter().any(|row| &row.id == id));
        Widget::Tree { id: self.id.into(), columns: self.columns, rows, window, ancestors, focused }
    }
}

/// The JSON of the document holding one tree in a group, at the host's revision.
pub(crate) fn document(screen: String, title: String, revision: u64, group: &str, tree: Tree) -> Result<String, String> {
    let root = Widget::Group { id: group.into(), label: String::new(), children: vec![tree.widget()] };
    let document = Document::new(screen, title, root).map_err(|e| format!("document: {e:?}"))?.with_revision(revision);
    manyui_json::encode(&document).map_err(|e| format!("encode: {e:?}"))
}
