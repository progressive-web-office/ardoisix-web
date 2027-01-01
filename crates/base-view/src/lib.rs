// SPDX-License-Identifier: AGPL-3.0-or-later
//! Ephemeral WebAssembly adapter. One same-origin worker owns one instance per query.
#![deny(unsafe_op_in_unsafe_fn)]
use ardoisix_bases::summary::{property_summary, property_values};
use ardoisix_bases::{parse_base, run, Date, NoteFile, Query, Vault};
use serde::Deserialize;
use std::cell::RefCell;

const MAX_REQUEST: usize = 2 * 1024 * 1024;
thread_local! { static BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) }; }

#[derive(Deserialize)]
struct Note {
    path: String,
    source: String,
}

#[derive(Deserialize)]
struct Input {
    definition: String,
    notes: Vec<Note>,
    now: i64,
    view: Option<String>,
    path: Option<String>,
    #[serde(default)]
    full: bool,
}

fn select_notes(request: &[u8]) -> Result<Vec<u8>, ()> {
    let input: Input = serde_json::from_slice(request).map_err(|_| ())?;
    if input.definition.len() > 65_536 || input.notes.len() > 256 {
        return Err(());
    }
    let base = parse_base(&input.definition).map_err(|_| ())?;
    let mut vault = Vault::new(
        input
            .notes
            .iter()
            .map(|n| NoteFile::markdown(&n.path, &n.source))
            .collect(),
    );
    let mut query = Query::new(Date::new(input.now, true).ok_or(())?);
    query.view = input.view;
    query.this = input.path.as_deref().map(|p| {
        vault
            .find(p)
            .unwrap_or_else(|| vault.add(NoteFile::bare(p)))
    });
    query.steps = 200_000;
    let result = run(&base, &vault, &query);
    if input.full {
        return serde_json::to_vec(&result).map_err(|_| ());
    }
    if !result.problems.is_empty() {
        return Err(());
    }
    let paths: Vec<_> = result
        .groups
        .into_iter()
        .flat_map(|group| group.rows.into_iter().map(|row| row.path))
        .collect();
    serde_json::to_vec(&paths).map_err(|_| ())
}

/// Reserve the input buffer before copying bytes from JS. Zero signals refusal.
#[unsafe(no_mangle)]
pub extern "C" fn reserve_input(len: usize) -> usize {
    if len == 0 || len > MAX_REQUEST {
        return 0;
    }
    reserve(len)
}

fn reserve(len: usize) -> usize {
    BUFFER.with(|buf| {
        let mut bytes = buf.borrow_mut();
        bytes.resize(len, 0);
        bytes.as_mut_ptr() as usize
    })
}

/// Replace the input buffer with JSON paths. Zero signals invalid input.
#[unsafe(no_mangle)]
pub extern "C" fn select_paths() -> usize {
    BUFFER.with(|buf| {
        let mut bytes = buf.borrow_mut();
        match select_notes(&bytes) {
            Ok(paths) => {
                *bytes = paths;
                bytes.len()
            }
            Err(()) => {
                bytes.clear();
                0
            }
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn output_ptr() -> usize {
    BUFFER.with(|buf| buf.borrow().as_ptr() as usize)
}

// WEB-021. Each snapshot owns a fresh instance. Transfer a single Markdown
// note at a time, keeping the query worker's 2 MiB limit independent.
thread_local! { static NOTES: RefCell<Vault> = RefCell::new(Vault::default()); }

#[unsafe(no_mangle)]
pub extern "C" fn reserve_property_input(len: usize) -> usize {
    if len > ardoisix_bases::vault::MAX_NOTE + 65_536 {
        return 0;
    }
    reserve(len)
}

#[unsafe(no_mangle)]
pub extern "C" fn add_note(path_bytes: usize) -> usize {
    BUFFER.with_borrow(|bytes| {
        let Some((path, source)) = bytes.split_at_checked(path_bytes) else {
            return 0;
        };
        let (Ok(path), Ok(source)) = (std::str::from_utf8(path), std::str::from_utf8(source))
        else {
            return 0;
        };
        if path.is_empty() || path_bytes > 65_536 {
            return 0;
        }
        let file = NoteFile::markdown(path, source);
        NOTES.with_borrow_mut(|vault| {
            vault.add(file);
            vault.files().len()
        })
    })
}

fn output(value: &impl serde::Serialize) -> usize {
    BUFFER.with_borrow_mut(|bytes| {
        bytes.clear();
        if serde_json::to_writer(&mut *bytes, value).is_err() {
            return 0;
        }
        bytes.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn list_properties() -> usize {
    NOTES.with_borrow(|vault| output(&property_summary(vault)))
}

#[unsafe(no_mangle)]
pub extern "C" fn list_values() -> usize {
    let rows = BUFFER.with_borrow(|bytes| {
        let key = std::str::from_utf8(bytes).ok()?;
        Some(NOTES.with_borrow(|vault| property_values(vault, key)))
    });
    rows.map_or(0, |values| output(&values))
}
