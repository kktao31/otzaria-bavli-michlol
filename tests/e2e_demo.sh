#!/usr/bin/env bash
# e2e_demo.sh — מריץ את כל צנרת הבנייה על ZIM הדגמה קטן ועל קטע מברכות,
# ובודק שהחבילה שנוצרה נטענת ומקשרת את דוגמאות ברכות ב. (node tests/check_pack.js).
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
python3 tests/fixtures/make_demo_zim.py "$T/demo.zim" > /dev/null
python3 build/michlol_source.py titles --zim "$T/demo.zim" --out "$T/titles.json"
node build/select.js --titles "$T/titles.json" --bavli tests/fixtures/bavli \
  --curated build/curated.tsv --stoplist build/stoplist.txt --min-article-bytes 100 --out "$T/selected.json"
python3 build/michlol_source.py articles --zim "$T/demo.zim" --select "$T/selected.json" --out "$T/articles.jsonl"
node build/pack.js --select "$T/selected.json" --articles "$T/articles.jsonl" --titles "$T/titles.json" --out "$T/data"
node tests/check_pack.js "$T/data"
