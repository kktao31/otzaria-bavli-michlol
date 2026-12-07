#!/usr/bin/env bash
# build-data.sh — בונה את חבילת הנתונים (plugin/data) מקצה לקצה.
#
# משתני סביבה (כולם אופציונליים):
#   WORK=work              תיקיית עבודה (קבצי ביניים גדולים; לא נכנסת ל-git)
#   ZIM_URL=...            קישור לקובץ ZIM של המכלול (או ארכיון שמכיל אותו)
#   ZIM_PATH=...           קובץ ZIM מקומי
#   SOURCE=zim|api         העדפת מקור כשלא ניתן קישור (ברירת מחדל zim, ואם אין — api)
#   MAX_CHARS=20000        אורך טקסט מרבי לערך
#   MAX_SINGLE_HITS=5000   מילה בודדת שכיחה מזה בש"ס לא תקושר (כנראה מילה רגילה)
#
# תלויות: python3 (libzim, beautifulsoup4, lxml), node 20+, git, 7z (לארכיונים).
set -euo pipefail
cd "$(dirname "$0")/.."

WORK="${WORK:-work}"
MAX_CHARS="${MAX_CHARS:-20000}"
MAX_SINGLE_HITS="${MAX_SINGLE_HITS:-5000}"
mkdir -p "$WORK"

echo "::group::טקסט הבבלי של אוצריא"
if [ ! -d "$WORK/otzaria-library" ]; then
  git clone --depth 1 --filter=blob:none --sparse https://github.com/Sivan22/otzaria-library.git "$WORK/otzaria-library"
  git -C "$WORK/otzaria-library" sparse-checkout set --no-cone "/אוצריא/תלמוד בבלי/סדר */*.txt"
fi
BAVLI="$WORK/otzaria-library/אוצריא/תלמוד בבלי"
ls "$BAVLI"/*/ | head -50
echo "::endgroup::"

echo "::group::איתור מקור המכלול"
SRC_JSON=$(python3 build/find_source.py --work "$WORK" --zim-url "${ZIM_URL:-}" --zim-path "${ZIM_PATH:-}" --prefer "${SOURCE:-zim}" | tail -n 1)
echo "$SRC_JSON"
MODE=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["mode"])' "$SRC_JSON")
if [ "$MODE" = "zim" ]; then
  SRC_ARGS=(--zim "$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["path"])' "$SRC_JSON")")
else
  SRC_ARGS=(--api "$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["url"])' "$SRC_JSON")")
fi
echo "::endgroup::"

echo "::group::כותרות והפניות"
python3 build/michlol_source.py titles "${SRC_ARGS[@]}" --out "$WORK/titles.json"
echo "::endgroup::"

echo "::group::בחירת מונחים מול הש\"ס"
node build/select.js --titles "$WORK/titles.json" --bavli "$BAVLI" \
  --curated build/curated.tsv --stoplist build/stoplist.txt \
  --max-single-hits "$MAX_SINGLE_HITS" --report 700 --out "$WORK/selected.json"
echo "::endgroup::"

echo "::group::שליפת הערכים וניקוי"
python3 build/michlol_source.py articles "${SRC_ARGS[@]}" --select "$WORK/selected.json" \
  --max-chars "$MAX_CHARS" --out "$WORK/articles.jsonl"
echo "::endgroup::"

echo "::group::אריזה"
node build/pack.js --select "$WORK/selected.json" --articles "$WORK/articles.jsonl" \
  --titles "$WORK/titles.json" --out plugin/data
cat plugin/data/build-info.json
echo "::endgroup::"

echo "::group::קישורים מאושרים (ai-links)"
node build/curated_links.js --data plugin/data --links ai-links
echo "::endgroup::"
