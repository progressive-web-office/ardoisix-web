// SPDX-FileCopyrightText: 2026 Sébastien Celles
// SPDX-License-Identifier: AGPL-3.0-or-later
//! The WebAssembly entry points, as in crates/base-view: the page reserves a buffer, copies
//! its JSON input into it, and reads the document from the same buffer.
use std::cell::RefCell;

const MAX_REQUEST: usize = 16 * 1024 * 1024;
thread_local! { static BUFFER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) }; }

/// Reserve the input buffer before copying bytes from JS. Zero signals refusal.
#[unsafe(no_mangle)]
pub extern "C" fn reserve_input(len: usize) -> usize {
    if len == 0 || len > MAX_REQUEST {
        return 0;
    }
    BUFFER.with(|buf| {
        let mut bytes = buf.borrow_mut();
        bytes.resize(len, 0);
        bytes.as_mut_ptr() as usize
    })
}

/// Replace the input buffer with the document `build` makes of it. Zero signals a refusal.
fn replace(build: fn(&str) -> Result<String, String>) -> usize {
    BUFFER.with(|buf| {
        let mut bytes = buf.borrow_mut();
        let built = std::str::from_utf8(&bytes).map_err(|_| ()).and_then(|text| build(text).map_err(|_| ()));
        match built {
            Ok(document) => {
                *bytes = document.into_bytes();
                bytes.len()
            }
            Err(()) => {
                bytes.clear();
                0
            }
        }
    })
}

/// The tags document (WEB-013).
#[unsafe(no_mangle)]
pub extern "C" fn tags_document() -> usize {
    replace(crate::tags_document)
}

/// The outgoing links document (WEB-015).
#[unsafe(no_mangle)]
pub extern "C" fn links_document() -> usize {
    replace(crate::links_document)
}

/// The incoming links document (WEB-016).
#[unsafe(no_mangle)]
pub extern "C" fn backlinks_document() -> usize {
    replace(crate::backlinks_document)
}

#[unsafe(no_mangle)]
pub extern "C" fn output_ptr() -> usize {
    BUFFER.with(|buf| buf.borrow().as_ptr() as usize)
}
