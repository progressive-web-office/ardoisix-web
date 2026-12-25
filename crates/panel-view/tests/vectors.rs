// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! WEB-013: the Rust tag model gives the outputs of the JavaScript reference, recorded in
//! tests/fixtures/tags-vectors.json by scripts/tags-vectors.mjs.
use ardoisix_web_panel_view::{filter_names, notes_with_tag, sort_tree, tag_tree, Node, Order, Tag, TagNode};
use serde_json::Value;

fn vectors() -> Value {
    let text = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/fixtures/tags-vectors.json")).unwrap();
    serde_json::from_str(&text).unwrap()
}

fn tags(v: &Value) -> Vec<Tag> {
    serde_json::from_value(v["tags"].clone()).unwrap()
}

fn plain(nodes: &[TagNode]) -> Value {
    Value::Array(
        nodes
            .iter()
            .map(|n| serde_json::json!({"name": n.name, "tag": n.tag, "count": n.count, "total": n.total, "children": plain(&n.children)}))
            .collect(),
    )
}

#[test]
fn web013_tag_tree_matches_the_reference() {
    let v = vectors();
    assert_eq!(plain(&tag_tree(&tags(&v))), v["tree"]);
}

#[test]
fn web013_sorted_trees_match_the_reference() {
    let v = vectors();
    for (name, order) in [("count", Order::Count), ("name", Order::Name), ("name-desc", Order::NameDesc)] {
        assert_eq!(plain(&sort_tree(tag_tree(&tags(&v)), order)), v["sorted"][name], "order {name}");
    }
}

#[test]
fn web013_filtered_names_match_the_reference() {
    let v = vectors();
    let all = tags(&v);
    for case in v["filtered"].as_array().unwrap() {
        let query = case["query"].as_str().unwrap();
        for (name, order) in [("count", Order::Count), ("name", Order::Name), ("name-desc", Order::NameDesc)] {
            let got: Vec<String> = filter_names(&all, query, order).into_iter().map(|t| t.name).collect();
            let want: Vec<String> = serde_json::from_value(case["names"][name].clone()).unwrap();
            assert_eq!(got, want, "query {query:?}, order {name}");
        }
    }
}

#[test]
fn web013_notes_with_a_tag_match_the_reference() {
    let v = vectors();
    let nodes: Vec<Node> = serde_json::from_value(v["nodes"].clone()).unwrap();
    for case in v["notes"].as_array().unwrap() {
        let tag = case["tag"].as_str().unwrap();
        let want: Vec<String> = serde_json::from_value(case["paths"].clone()).unwrap();
        assert_eq!(notes_with_tag(&nodes, tag), want, "tag {tag}");
    }
}
