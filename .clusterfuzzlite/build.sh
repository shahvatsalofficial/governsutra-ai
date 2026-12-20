#!/bin/bash -eu
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Vatsal Shah
# Build the GovernSutra ClusterFuzzLite target. Jazzer.js is installed from the
# committed lockfile so every package is checked against a sha512 hash.

cd "$SRC/governsutra-ai"

JAZZER_DIR="$(mktemp -d)"
cp "$SRC/governsutra-ai/.clusterfuzzlite/jazzer/package.json" \
  "$SRC/governsutra-ai/.clusterfuzzlite/jazzer/package-lock.json" "$JAZZER_DIR/"
( cd "$JAZZER_DIR" && npm ci --no-audit --no-fund --ignore-scripts )
mkdir -p "$SRC/governsutra-ai/node_modules"
cp -rn "$JAZZER_DIR"/node_modules/. "$SRC/governsutra-ai/node_modules/"
rm -rf "$JAZZER_DIR"

compile_javascript_fuzzer governsutra-ai .clusterfuzzlite/fuzz_validate_system.cjs
