"""fetch_articles.py — מוריד ערכים מהמכלול (API) ומנקה אותם כמו בצנרת הרגילה.

לשימוש מקומי (CI של GitHub חסום ב-API של המכלול). רק לערכים שנבדקו ידנית שאינם פירושונים.
  python ai-links/tools/fetch_articles.py <titles.txt> <out.jsonl>
"""
import json, os, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "build"))
from michlol_source import clean_html, relevance, USER_AGENT  # noqa: E402

API = "https://www.hamichlol.org.il/w/api.php"
titles = [t.strip() for t in open(sys.argv[1], encoding="utf-8") if t.strip()]
with open(sys.argv[2], "w", encoding="utf-8") as out:
    for t in titles:
        q = urllib.parse.urlencode({"action": "parse", "format": "json", "page": t, "prop": "text", "redirects": 1,
                                    "disableeditsection": 1, "disablelimitreport": 1, "disabletoc": 1})
        req = urllib.request.Request(API + "?" + q, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                res = json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            print("שגיאה:", t, e, file=sys.stderr); continue
        if "parse" not in res:
            print("לא נמצא:", t, file=sys.stderr); continue
        clean, cut = clean_html(res["parse"]["text"]["*"], 20000)
        out.write(json.dumps({"t": t, "h": clean, "cut": cut, "rel": relevance(clean)}, ensure_ascii=False) + "\n")
        print("✓", t, file=sys.stderr)
        time.sleep(0.2)
