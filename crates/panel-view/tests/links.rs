// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! WEB-015: the outgoing links panel as one manyui-document/1 document.
use ardoisix_web_panel_view::{link_item, links_document, section_item};
use serde_json::{json, Value};

fn input(extra: Value) -> Value {
    let mut base = json!({
        "screen": "ardoisix-links",
        "revision": 3,
        "title": "Liens sortants",
        "labels": {"link": "Lien", "count": "Nombre", "found": "Liens", "files": "Fichiers", "missing": "Non trouvés"},
        "found": ["Dossier/B.md", "C.md"],
        "files": ["Images/plan.png"],
        "missing": ["Absente"],
    });
    base.as_object_mut().unwrap().extend(extra.as_object().unwrap().clone());
    base
}

fn build(extra: Value) -> Value {
    let text = links_document(&input(extra).to_string()).expect("a document");
    manyui_json::decode(&text).expect("valid manyui-document/1");
    serde_json::from_str(&text).unwrap()
}

fn tree(doc: &Value) -> &Value {
    &doc["root"]["children"][0]
}

fn rows(doc: &Value) -> Vec<(String, u64, Vec<String>)> {
    tree(doc)["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| (r["id"].as_str().unwrap().to_owned(), r["depth"].as_u64().unwrap(), serde_json::from_value(r["cells"].clone()).unwrap()))
        .collect()
}

#[test]
fn web015_notes_then_files_then_missing_links_in_the_host_order() {
    let doc = build(json!({}));
    assert_eq!(doc["revision"], 3);
    assert_eq!(tree(&doc)["type"], "tree");
    assert_eq!(tree(&doc)["columns"][0]["header"], "Lien");
    let cells: Vec<(u64, Vec<String>)> = rows(&doc).into_iter().map(|r| (r.1, r.2)).collect();
    assert_eq!(
        cells,
        vec![
            (0, vec!["Liens".into(), "2".into()]),
            (1, vec!["B — Dossier".into(), String::new()]),
            (1, vec!["C".into(), String::new()]),
            (0, vec!["Fichiers".into(), "1".into()]),
            (1, vec!["plan.png — Images".into(), String::new()]),
            (0, vec!["Non trouvés".into(), "1".into()]),
            (1, vec!["Absente".into(), String::new()]),
        ]
    );
    let ids: Vec<String> = rows(&doc).into_iter().map(|r| r.0).collect();
    assert_eq!(ids[0], section_item("found"));
    assert_eq!(ids[1], link_item("note", "Dossier/B.md"));
    assert_eq!(ids[4], link_item("file", "Images/plan.png"));
    assert_eq!(ids[6], link_item("missing", "Absente"));
}

#[test]
fn web015_empty_sections_are_left_out_and_collapsed_ones_hide_their_links() {
    let doc = build(json!({"files": [], "collapsed": ["found"]}));
    let cells: Vec<Vec<String>> = rows(&doc).into_iter().map(|r| r.2).collect();
    assert_eq!(cells, vec![vec!["Liens".to_owned(), "2".into()], vec!["Non trouvés".into(), "1".into()], vec!["Absente".into(), String::new()]]);
    let first = &tree(&doc)["rows"][0];
    assert_eq!((first["expandable"].as_bool(), first["expanded"].as_bool()), (Some(true), Some(false)));
}

#[test]
fn web015_no_link_gives_an_empty_tree() {
    let doc = build(json!({"found": [], "files": [], "missing": []}));
    assert!(rows(&doc).is_empty());
}

#[test]
fn web015_long_lists_are_windowed_under_their_section() {
    let found: Vec<String> = (0..5000).map(|i| format!("n{i:04}.md")).collect();
    let doc = build(json!({"found": found, "files": [], "missing": [], "offset": 500}));
    assert_eq!(tree(&doc)["window"], json!({"offset": 500, "total": 5001}));
    assert_eq!(tree(&doc)["ancestors"], json!(["Liens"]));
}

#[test]
fn web015_input_that_is_not_the_panel_state_is_refused() {
    assert!(links_document("not json").is_err());
    assert!(links_document(&input(json!({"unknown": 1})).to_string()).is_err());
    // An item ID the document cannot hold.
    assert!(links_document(&input(json!({"found": [format!("{}.md", "x".repeat(9000))]})).to_string()).is_err());
}
