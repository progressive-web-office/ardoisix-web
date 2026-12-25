// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The order of `Intl.Collator('fr', {sensitivity: 'base', numeric: true})`, which the
//! JavaScript model sorts with, for the characters of tags and paths: case and accents
//! ignored, numbers by value, spaces then punctuation then digits then letters.
use std::cmp::Ordering;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Punctuation and symbols in the collation order of the root locale.
const PUNCTUATION: &str = "_-,;:!?.'\"()[]{}§¶@*/\\&#%‰†‡•`´˜^¨+±<=>¬|¦~¤¢$£¥€";

#[derive(PartialEq, Eq, PartialOrd, Ord)]
enum Element {
    Space,
    Punctuation(usize),
    Symbol(char),
    Number(String),
    Letter(char),
    Other(char),
}

fn base_chars(text: &str) -> Vec<char> {
    let mut out = Vec::new();
    for c in text.nfd().filter(|c| !is_combining_mark(*c)) {
        match c {
            'œ' | 'Œ' => out.extend(['o', 'e']),
            'æ' | 'Æ' => out.extend(['a', 'e']),
            'ß' => out.extend(['s', 's']),
            _ => out.extend(c.to_lowercase()),
        }
    }
    out
}

fn elements(text: &str) -> Vec<Element> {
    let chars = base_chars(text);
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        if c.is_ascii_digit() {
            let start = i;
            while i < chars.len() && chars[i].is_ascii_digit() {
                i += 1;
            }
            let digits: String = chars[start..i].iter().collect();
            let value = digits.trim_start_matches('0');
            // Same value: shorter numbers first, so that "2" < "10" and "07" == "7".
            out.push(Element::Number(format!("{:0>40}", value)));
            continue;
        }
        out.push(if c.is_whitespace() {
            Element::Space
        } else if let Some(rank) = PUNCTUATION.chars().position(|p| p == c) {
            Element::Punctuation(rank)
        } else if c.is_alphabetic() {
            if c.is_ascii() || ('\u{00C0}'..='\u{024F}').contains(&c) {
                Element::Letter(c)
            } else {
                Element::Other(c)
            }
        } else {
            Element::Symbol(c)
        });
        i += 1;
    }
    out
}

/// Compare two texts as the JavaScript model's collator does.
pub fn compare(a: &str, b: &str) -> Ordering {
    elements(a).cmp(&elements(b))
}

#[cfg(test)]
mod tests {
    use super::compare;
    use std::cmp::Ordering::*;

    #[test]
    fn case_accents_and_ligatures_are_ignored() {
        assert_eq!(compare("été", "Ete"), Equal);
        assert_eq!(compare("Œuvre", "oeuvre"), Equal);
        assert_eq!(compare("ça", "ca"), Equal);
    }

    #[test]
    fn numbers_compare_by_value() {
        assert_eq!(compare("item2", "item10"), Less);
        assert_eq!(compare("item07", "item7"), Equal);
    }

    #[test]
    fn punctuation_before_digits_before_letters() {
        assert_eq!(compare("item_b", "item-a"), Less);
        assert_eq!(compare("item-a", "item2"), Less);
        assert_eq!(compare("item2", "itema"), Less);
    }
}
