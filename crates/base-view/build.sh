#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
crate_dir=$(pwd -P)
cache_dir=${CARGO_HOME:-"$HOME/.cargo"}
# rustc uses the last matching prefix. Map the cache to /cargo even when it
# lives inside HOME. Keep each argument intact if a directory contains spaces.
sep=$(printf '\037')
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$HOME=/build${sep}--remap-path-prefix=$crate_dir=/ardoisix/base-view${sep}--remap-path-prefix=$cache_dir=/cargo"
cargo build --locked --release --target wasm32-unknown-unknown
cp "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/release/ardoisix_web_base_view.wasm" ../../src/base-view.wasm
