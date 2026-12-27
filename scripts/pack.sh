#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Contributors to NVIDIA GPU Stats Revived

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="${ROOT_DIR}/extension"
DIST_DIR="${ROOT_DIR}/dist"
UUID="$(node -e "console.log(JSON.parse(require('fs').readFileSync('${EXT_DIR}/metadata.json','utf8')).uuid)")"
ZIP_PATH="${DIST_DIR}/${UUID}.zip"

mkdir -p "${DIST_DIR}"
rm -f "${ZIP_PATH}"

glib-compile-schemas --strict --dry-run "${EXT_DIR}/schemas"

(
    cd "${EXT_DIR}"
    zip -r -9 "${ZIP_PATH}" . -x 'schemas/gschemas.compiled' '*.swp' '.DS_Store'
)

echo "Built EGO package: ${ZIP_PATH}"
