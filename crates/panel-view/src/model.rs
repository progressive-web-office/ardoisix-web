// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The tag model of `ardoisix-shell/ardoisix-vault-panels-model.mjs`, ported: the reference
//! stays the JavaScript, and tests/vectors.rs checks this port against its outputs.
use crate::collate::compare;
use serde::Deserialize;
use std::cmp::Ordering;
use unicode_normalization::UnicodeNormalization;

/// A tag of the vault summary: its name as first written, and the notes using it.
#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
pub struct Tag {
    pub name: String,
    #[serde(default)]
    pub count: u64,
}

/// A note of the vault graph, with its tags.
#[derive(Clone, Debug, Deserialize)]
pub struct Node {
    pub path: String,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
}

/// A tag in the tree of nested tags: `name` is its last part, `tag` the whole tag, `count`
/// the notes using exactly it and `total` that count plus those of its children.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TagNode {
    pub name: String,
    pub tag: String,
    pub count: u64,
    pub total: u64,
    pub children: Vec<TagNode>,
}

/// The orders of the panel's sort button.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Default)]
pub enum Order {
    /// Most notes first, then by name.
    #[default]
    #[serde(rename = "count")]
    Count,
    #[serde(rename = "name")]
    Name,
    #[serde(rename = "name-desc")]
    NameDesc,
}

/// Lower case without accents, as the JavaScript `normalize` (NFD, U+0300–U+036F removed).
pub fn normalize(text: &str) -> String {
    text.nfd().filter(|c| !('\u{0300}'..='\u{036F}').contains(c)).collect::<String>().to_lowercase()
}

/// Tags `a/b/c` as a tree, each level by name.
pub fn tag_tree(tags: &[Tag]) -> Vec<TagNode> {
    struct Building {
        name: String,
        tag: String,
        count: u64,
        children: Vec<(String, Building)>,
    }
    fn child<'a>(level: &'a mut Vec<(String, Building)>, key: String, name: &str, tag: String) -> &'a mut Building {
        let at = match level.iter().position(|(k, _)| *k == key) {
            Some(at) => at,
            None => {
                level.push((key, Building { name: name.to_owned(), tag, count: 0, children: Vec::new() }));
                level.len() - 1
            }
        };
        &mut level[at].1
    }
    fn finish(level: Vec<(String, Building)>) -> Vec<TagNode> {
        let mut nodes: Vec<TagNode> = level
            .into_iter()
            .map(|(_, b)| {
                let children = finish(b.children);
                let total = b.count + children.iter().map(|c| c.total).sum::<u64>();
                TagNode { name: b.name, tag: b.tag, count: b.count, total, children }
            })
            .collect();
        nodes.sort_by(|a, b| compare(&a.name, &b.name));
        nodes
    }
    let mut roots: Vec<(String, Building)> = Vec::new();
    for Tag { name, count } in tags {
        let parts: Vec<&str> = name.split('/').filter(|p| !p.is_empty()).collect();
        let mut level = &mut roots;
        for (index, part) in parts.iter().enumerate() {
            let built = child(level, part.to_lowercase(), part, parts[..=index].join("/"));
            if index + 1 == parts.len() {
                built.count += count;
            }
            level = &mut built.children;
        }
    }
    finish(roots)
}

fn by_size(a: &TagNode, b: &TagNode) -> Ordering {
    b.total.cmp(&a.total).then_with(|| compare(&a.name, &b.name))
}

/// One level sorted.
pub fn sort_items(mut items: Vec<TagNode>, order: Order) -> Vec<TagNode> {
    match order {
        Order::Count => items.sort_by(by_size),
        Order::Name => items.sort_by(|a, b| compare(&a.name, &b.name)),
        Order::NameDesc => items.sort_by(|a, b| compare(&b.name, &a.name)),
    }
    items
}

/// Every level sorted.
pub fn sort_tree(items: Vec<TagNode>, order: Order) -> Vec<TagNode> {
    sort_items(items, order)
        .into_iter()
        .map(|node| TagNode { children: sort_tree(node.children, order), ..node })
        .collect()
}

/// The tags whose whole name holds the query, ignoring case and accents, as a flat list.
pub fn filter_names(tags: &[Tag], query: &str, order: Order) -> Vec<TagNode> {
    let wanted = normalize(query);
    let wanted = wanted.trim();
    let items = tags
        .iter()
        .filter(|t| wanted.is_empty() || normalize(&t.name).contains(wanted))
        .map(|t| TagNode { name: t.name.clone(), tag: t.name.clone(), count: t.count, total: t.count, children: Vec::new() })
        .collect();
    sort_items(items, order)
}

/// Paths of the notes using `tag` or a tag nested under it, whatever the case.
pub fn notes_with_tag(nodes: &[Node], tag: &str) -> Vec<String> {
    let wanted = tag.to_lowercase();
    let nested = format!("{wanted}/");
    let mut paths: Vec<String> = nodes
        .iter()
        .filter(|n| {
            n.tags.iter().flatten().any(|own| {
                let lower = own.to_lowercase();
                lower == wanted || lower.starts_with(&nested)
            })
        })
        .map(|n| n.path.clone())
        .collect();
    paths.sort_by(|a, b| compare(a, b));
    paths
}
