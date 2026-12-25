// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! WEB-016: the incoming links panel as one manyui-document/1 document.
use ardoisix_web_panel_view::{backlinks_document, citation_item, incoming_item};
use serde_json::{json, Value};

fn input(extra: Value) -> Value {
    let mut base = json!({
        "screen": "ardoisix-backlinks",
        "revision": 4,
        "title": "Liens entrants",
        "labels": {"note": "Note", "count": "Lignes"},
        "notes": [
            {"path": "Journal/Lundi.md", "lines": ["Vu [[Idées]] ce matin", "Encore [[Idées]]"]},
            {"path": "Plan.md", "lines": ["Voir [ici](Idées.md)"]},
        ],
    });
    base.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    base
}

fn build(extra: Value) -> Value {
    let text = backlinks_document(&input(extra).to_string()).expect("a document");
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
        .map(|r| {
            (
                r["id"].as_str().unwrap().to_owned(),
                r["depth"].as_u64().unwrap(),
                serde_json::from_value(r["cells"].clone()).unwrap(),
            )
        })
        .collect()
}

#[test]
fn web016_notes_in_the_host_order_unfold_to_their_citing_lines() {
    let doc = build(json!({}));
    assert_eq!(doc["revision"], 4);
    assert_eq!(doc["screen_id"], "ardoisix-backlinks");
    assert_eq!(doc["root"]["id"], "backlinks-panel");
    assert_eq!(tree(&doc)["id"], "backlinks");
    assert_eq!(tree(&doc)["columns"][0]["header"], "Note");
    assert_eq!(
        tree(&doc)["columns"][1],
        json!({"header": "Lignes", "align": "end"})
    );
    let cells: Vec<(u64, Vec<String>)> = rows(&doc).into_iter().map(|r| (r.1, r.2)).collect();
    assert_eq!(
        cells,
        vec![
            (0, vec!["Lundi — Journal".into(), "2".into()]),
            (1, vec!["Vu [[Idées]] ce matin".into(), String::new()]),
            (1, vec!["Encore [[Idées]]".into(), String::new()]),
            (0, vec!["Plan".into(), "1".into()]),
            (1, vec!["Voir [ici](Idées.md)".into(), String::new()]),
        ]
    );
    let ids: Vec<String> = rows(&doc).into_iter().map(|r| r.0).collect();
    assert_eq!(ids[0], incoming_item("Journal/Lundi.md"));
    assert_eq!(ids[0], json!(["incoming", "Journal/Lundi.md"]).to_string());
    assert_eq!(ids[2], citation_item("Journal/Lundi.md", 1));
    assert_eq!(ids[2], json!(["line", "Journal/Lundi.md", 1]).to_string());
    let first = &tree(&doc)["rows"][0];
    assert_eq!(
        (first["expandable"].as_bool(), first["expanded"].as_bool()),
        (Some(true), Some(true))
    );
}

#[test]
fn web016_folded_notes_hide_their_lines_and_a_note_without_line_does_not_unfold() {
    let doc = build(json!({
        "collapsed": ["Journal/Lundi.md"],
        "notes": [{"path": "Journal/Lundi.md", "lines": ["a"]}, {"path": "Vide.md", "lines": []}],
    }));
    let cells: Vec<Vec<String>> = rows(&doc).into_iter().map(|r| r.2).collect();
    assert_eq!(
        cells,
        vec![
            vec!["Lundi — Journal".to_owned(), "1".into()],
            vec!["Vide".into(), "0".into()]
        ]
    );
    let rows = tree(&doc)["rows"].as_array().unwrap();
    assert_eq!(
        (
            rows[0]["expandable"].as_bool(),
            rows[0]["expanded"].as_bool()
        ),
        (Some(true), Some(false))
    );
    assert_eq!(rows[1]["expandable"].as_bool(), Some(false));
}

#[test]
fn web016_lines_stay_plain_text_whatever_their_script() {
    let line = "‏مرحبا [[Idées]] <b>gras</b>";
    let doc = build(json!({"notes": [{"path": "عربي/ملاحظة.md", "lines": [line]}]}));
    let cells: Vec<Vec<String>> = rows(&doc).into_iter().map(|r| r.2).collect();
    assert_eq!(
        cells,
        vec![
            vec!["ملاحظة — عربي".to_owned(), "1".into()],
            vec![line.to_owned(), String::new()]
        ]
    );
}

#[test]
fn web016_no_incoming_link_gives_an_empty_tree() {
    assert!(rows(&build(json!({"notes": []}))).is_empty());
}

#[test]
fn web016_long_lists_are_windowed_under_their_note() {
    let lines: Vec<String> = (0..5000).map(|i| format!("ligne {i}")).collect();
    let doc = build(json!({"notes": [{"path": "Gros.md", "lines": lines}], "offset": 700}));
    assert_eq!(tree(&doc)["window"], json!({"offset": 700, "total": 5001}));
    assert_eq!(tree(&doc)["ancestors"], json!(["Gros"]));
}

#[test]
fn web016_input_that_is_not_the_panel_state_is_refused() {
    assert!(backlinks_document("not json").is_err());
    assert!(backlinks_document(&input(json!({"unknown": 1})).to_string()).is_err());
    assert!(backlinks_document(
        &input(json!({"notes": [{"path": "a.md", "lines": [], "extra": 1}]})).to_string()
    )
    .is_err());
    assert!(backlinks_document(
        &input(json!({"notes": [{"path": format!("{}.md", "x".repeat(9000)), "lines": []}]}))
            .to_string()
    )
    .is_err());
}
