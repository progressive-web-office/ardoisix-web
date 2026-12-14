#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
crate_dir=$(pwd -P)
cache_dir=${CARGO_HOME:-"$HOME/.cargo"}
export RUSTFLAGS="--remap-path-prefix=$cache_dir=/cargo --remap-path-prefix=$crate_dir=/ardoisix/base-view --remap-path-prefix=$HOME=/build"
cargo build --locked --release --target wasm32-unknown-unknown
cp "${CARGO_TARGET_DIR:-target}/wasm32-unknown-unknown/release/ardoisix_web_base_view.wasm" ../../src/base-view.wasm
