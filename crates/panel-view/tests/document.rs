// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! WEB-013: the tags panel as one manyui-document/1 document.
use ardoisix_web_panel_view::tags_document;
use serde_json::{json, Value};

fn input(extra: Value) -> Value {
    let mut base = json!({
        "screen": "ardoisix-tags",
        "revision": 1,
        "title": "Mots-clés",
        "labels": {"tag": "Mot-clé", "notes": "Notes"},
        "tags": [
            {"name": "projet", "count": 3},
            {"name": "projet/ardoisix", "count": 1200},
            {"name": "été", "count": 4},
        ],
    });
    base.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    base
}

fn build(extra: Value) -> Value {
    let text = tags_document(&input(extra).to_string()).expect("a document");
    // What the builder writes decodes as a valid ManyUI document.
    manyui_json::decode(&text).expect("valid manyui-document/1");
    serde_json::from_str(&text).unwrap()
}

fn tree(doc: &Value) -> &Value {
    fn find(v: &Value) -> Option<&Value> {
        if v.get("type").and_then(Value::as_str) == Some("tree") {
            return Some(v);
        }
        match v {
            Value::Object(m) => m.values().find_map(find),
            Value::Array(a) => a.iter().find_map(find),
            _ => None,
        }
    }
    find(doc).expect("a tree")
}

fn rows(doc: &Value) -> Vec<(String, u64, bool, bool, Vec<String>)> {
    tree(doc)["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| {
            (
                r["id"].as_str().unwrap().to_owned(),
                r["depth"].as_u64().unwrap(),
                r["expandable"].as_bool().unwrap(),
                r["expanded"].as_bool().unwrap(),
                serde_json::from_value(r["cells"].clone()).unwrap(),
            )
        })
        .collect()
}

fn tag_id(tag: &str) -> String {
    json!(["tag", tag]).to_string()
}

#[test]
fn web013_tags_are_a_tree_with_a_count_column() {
    let doc = build(json!({}));
    assert_eq!(doc["screen_id"], "ardoisix-tags");
    assert_eq!(doc["revision"], 1);
    let columns: Vec<String> = tree(&doc)["columns"].as_array().unwrap().iter().map(|c| c["header"].as_str().unwrap().to_owned()).collect();
    assert_eq!(columns, ["Mot-clé", "Notes"]);
    assert_eq!(tree(&doc)["columns"][1]["align"], "end");
    // Most notes first by default, counts with the parent's nested notes, grouped in French.
    assert_eq!(
        rows(&doc),
        vec![
            (tag_id("projet"), 0, true, false, vec!["#projet".into(), "1\u{202f}203".into()]),
            (tag_id("été"), 0, false, false, vec!["#été".into(), "4".into()]),
        ]
    );
}

#[test]
fn web013_expanded_tags_show_their_nested_tags() {
    let doc = build(json!({"expanded": ["projet"], "order": "name"}));
    let ids: Vec<_> = rows(&doc).into_iter().map(|r| (r.0, r.1, r.3)).collect();
    assert_eq!(ids, vec![(tag_id("été"), 0, false), (tag_id("projet"), 0, true), (tag_id("projet/ardoisix"), 1, false)]);
}

#[test]
fn web013_a_shown_tag_lists_its_notes_below_it() {
    let doc = build(json!({"shown": [{"tag": "été", "notes": ["Journal/Août.md", "Plage.md"]}]}));
    let rows = rows(&doc);
    assert_eq!(rows[1].0, tag_id("été"));
    assert!(rows[1].2 && rows[1].3, "a shown tag is expanded");
    assert_eq!(rows[2], (json!(["note", "été", "Journal/Août.md"]).to_string(), 1, false, false, vec!["Août — Journal".into(), String::new()]));
    assert_eq!(rows[3].4[0], "Plage");
}

#[test]
fn web013_a_filter_lists_matching_tags_by_whole_name() {
    let doc = build(json!({"query": "ARDOI"}));
    assert_eq!(rows(&doc), vec![(tag_id("projet/ardoisix"), 0, false, false, vec!["#projet/ardoisix".into(), "1\u{202f}200".into()])]);
}

#[test]
fn web013_long_lists_are_windowed() {
    let tags: Vec<Value> = (0..5000).map(|i| json!({"name": format!("t{i:04}"), "count": 1})).collect();
    let doc = build(json!({"tags": tags, "order": "name", "offset": 4500}));
    assert_eq!(tree(&doc)["window"], json!({"offset": 904, "total": 5000}));
    assert_eq!(rows(&doc).len(), 4096);
    assert_eq!(rows(&doc)[0].0, tag_id("t0904"));
}

#[test]
fn web013_text_in_any_script_and_direction_is_kept_as_written() {
    // ManyUI draws each field as a bidi isolate and escapes controls (MUI-057).
    let doc = build(json!({
        "tags": [{"name": "مشروع", "count": 2}, {"name": "a\u{202e}b", "count": 1}],
        "shown": [{"tag": "مشروع", "notes": ["ملاحظة.md", "a\u{7}.md"]}],
    }));
    let labels: Vec<String> = rows(&doc).iter().map(|r| r.4[0].clone()).collect();
    assert_eq!(labels, ["#مشروع", "ملاحظة", "a\u{7}", "#a\u{202e}b"]);
}

#[test]
fn web013_input_that_is_not_the_panel_state_is_refused() {
    assert!(tags_document("not json").is_err());
    assert!(tags_document(&input(json!({"unknown": 1})).to_string()).is_err());
}

#[test]
fn web013_a_window_inside_a_tag_names_its_ancestors() {
    let mut tags: Vec<Value> = vec![json!({"name": "a", "count": 1})];
    tags.extend((0..5000).map(|i| json!({"name": format!("a/b/t{i:04}"), "count": 1})));
    let doc = build(json!({"tags": tags, "order": "name", "expanded": ["a", "a/b"], "offset": 100}));
    assert_eq!(tree(&doc)["window"], json!({"offset": 100, "total": 5002}));
    assert_eq!(rows(&doc)[0].1, 2);
    assert_eq!(tree(&doc)["ancestors"], json!(["#a", "#b"]));
}

#[test]
fn web013_a_note_path_too_long_for_an_item_id_is_refused() {
    let path = format!("{}.md", "x".repeat(9000));
    let long = input(json!({"shown": [{"tag": "été", "notes": [path]}]}));
    assert!(tags_document(&long.to_string()).is_err());
}
