#!/usr/bin/env bash
# package.sh — אורז את plugin/ לקובץ .otzplugin (ZIP, manifest.json בשורש).
# בדיקה מלאה (כמו בחנות): node <otzaria-plugin-validator>/src/cli.js plugin
set -euo pipefail
cd "$(dirname "$0")/.."
ID=$(node -p 'require("./plugin/manifest.json").id')
VER=$(node -p 'require("./plugin/manifest.json").version')
OUT="dist/${ID}-${VER}.otzplugin"
mkdir -p dist
rm -f "$OUT"
if [ ! -f plugin/data/index.js ]; then
  echo "אזהרה: plugin/data/index.js חסר — החבילה תיבנה בלי נתוני המכלול." >&2
fi
(cd plugin && zip -q -r -X "../$OUT" . -x '*.md' -x '.*' -x '*/.*' -x 'data/build-info.json')
echo "$OUT ($(du -h "$OUT" | cut -f1))"
