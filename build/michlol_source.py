#!/usr/bin/env python3
"""
michlol_source.py — שליפת נתוני המכלול בזמן בנייה (לא בזמן ריצה!).

שני מקורות אפשריים:
  --zim PATH       קובץ ZIM של המכלול (Kiwix / דף "המכלול:להורדה"), נקרא עם python-libzim.
  --api URL        ה-api.php של המכלול (MediaWiki), למשל https://www.hamichlol.org.il/w/api.php

פקודות:
  titles    → titles.json: כל הערכים (כותרת, אורך, האם פירושונים) וכל ההפניות.
  articles  → articles.jsonl: HTML נקי של הערכים שנבחרו ב-selected.json.

דוגמה:
  python3 build/michlol_source.py titles   --zim work/hamichlol.zim --out work/titles.json
  python3 build/michlol_source.py articles --zim work/hamichlol.zim --select work/selected.json \
      --out work/articles.jsonl
"""
import argparse
import concurrent.futures
import gzip
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

USER_AGENT = "OtzariaBavliMichlolBuilder/1.0 (offline plugin data build)"

# מילות מפתח שמעידות שערך עוסק בעולם התורה/הגמרא (לסינון מונחים מקריים כמו "והא", "שאה").
RELEVANCE_WORDS = [
    "תלמוד", "משנה", "גמרא", "הלכה", "חז\"ל", "חז״ל", "תנא", "תנאים", "אמורא", "אמוראים",
    "ש\"ס", "ש״ס", "מסכת", "ברייתא", "פסוק", "תנ\"ך", "תנ״ך", "מקרא", "מדרש", "רש\"י", "רש״י",
    "רמב\"ם", "רמב״ם", "שולחן ערוך", "פוסקים", "ראשונים", "אחרונים", "בית המקדש", "קרבן", "קורבן",
    "מצווה", "מצוות", "איסור", "טומאה", "סנהדרין", "תוספות", "תורה", "הקב\"ה", "הקב״ה", "חכמים",
    "דאורייתא", "דרבנן", "בבלי", "ירושלמי", "תפילה", "ברכה", "שבת", "כהן", "כהנים", "נביא",
]


def relevance(html):
    """מספר מילות המפתח השונות שמופיעות בטקסט הערך."""
    text = re.sub(r"<[^>]+>", " ", html)
    return sum(1 for w in RELEVANCE_WORDS if w in text)


DISAMBIG_RE = re.compile(r"(דף פירושונים|דפי פירושונים|class=\"[^\"]*disambig|id=\"disambig)")

# ------------------------------------------------------------------ ניקוי HTML

DROP_SELECTORS = [
    "table", "style", "script", "link", "meta", "noscript", "img", "figure", "audio", "video",
    "svg", "math", "map", "iframe", "object",
    ".navbox", ".infobox", ".toc", "#toc", ".mw-editsection", "sup.reference", ".reference",
    "ol.references", ".references", ".mw-references-wrap", ".reflist", ".thumb", ".gallery",
    ".noprint", ".metadata", ".ambox", ".mbox", ".mw-empty-elt", ".catlinks", "#catlinks",
    ".printfooter", ".mw-cite-backlink", ".sister-project", ".navigation-not-searchable",
    ".hatnote", ".dablink", ".rellink", ".mw-jump-link", "#siteSub", "#contentSub",
    ".mw-indicators", ".error", ".scribunto-error", ".stub", ".shortdescription", ".sistersitebox", ".portal",
    ".mw-kartographer-maplink", ".geo", ".coordinates", "#coordinates", ".mw-headline-anchor",
    "[style*='display:none']", "[style*='display: none']", ".kiwix", "#mw-content-subtitle",
]

DROP_SECTIONS = {
    "הערות שוליים", "קישורים חיצוניים", "לקריאה נוספת", "ראו גם", "ביבליוגרפיה",
    "הערות", "מקורות", "מקורות וקישורים חיצוניים", "קישורים", "לקריאה נוספת וקישורים חיצוניים",
    "גלריה", "גלריית תמונות", "סימוכין",
}

KEEP_TAGS = {
    "p", "h2", "h3", "h4", "ul", "ol", "li", "b", "strong", "i", "em", "blockquote",
    "dl", "dt", "dd", "a", "br", "sub", "sup", "small", "q",
}


def _title_from_href(href, base_paths=("./", "/wiki/", "/w/index.php?title=", "../")):
    if not href or href.startswith("#"):
        return None
    if re.match(r"^[a-z]+:", href) and not href.startswith("./"):
        return None  # קישור חיצוני
    h = href
    for b in base_paths:
        if h.startswith(b):
            h = h[len(b):]
            break
    else:
        if "/" in h.split("#")[0] or "?" in h:
            return None
    h = h.split("#")[0].split("&")[0]
    if not h:
        return None
    t = urllib.parse.unquote(h).replace("_", " ").strip()
    if ":" in t.split(" ")[0]:
        return None  # קטגוריה/קובץ/תבנית
    return t


def clean_html(html, max_chars=20000):
    """HTML של ערך → HTML מצומצם ובטוח לתצוגה בחלונית. מחזיר (html, truncated)."""
    soup = BeautifulSoup(html, "lxml")
    root = soup.select_one(".mw-parser-output") or soup.select_one("#mw-content-text") or soup.body or soup
    for c in root.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for sel in DROP_SELECTORS:
        for el in root.select(sel):
            el.decompose()

    # mwoffliner עוטף מקטעים ב-<details>/<section>; משטחים אותם.
    for el in root.find_all(["details", "section", "summary"]):
        el.unwrap()

    # הסרת מקטעים שאינם תוכן (הערות שוליים, קישורים חיצוניים...).
    headings = root.find_all(["h2", "h3", "h4"])
    for h in headings:
        if h.parent is None:
            continue
        text = h.get_text(" ", strip=True)
        if text in DROP_SECTIONS:
            level = int(h.name[1])
            sib = h.next_sibling
            h.decompose()
            while sib is not None:
                nxt = sib.next_sibling
                if isinstance(sib, Tag) and sib.name in ("h2", "h3", "h4") and int(sib.name[1]) <= level:
                    break
                sib.extract()
                sib = nxt

    # קישורים: פנימיים → data-t, חיצוניים → טקסט בלבד.
    for a in root.find_all("a"):
        t = _title_from_href(a.get("href")) if a.get("href") else None
        if not t and a.get("title") and not a.get("href", "").startswith(("http", "//")):
            t = a.get("title")
        if a.get("class") and ("external" in a.get("class") or "new" in a.get("class")):
            t = None
        if t:
            a.attrs = {"data-t": t}
        else:
            a.unwrap()

    # כל תגית שאינה ברשימה — פותחים; מסירים מאפיינים.
    for el in list(root.find_all(True)):
        if el.parent is None:
            continue
        if el.name in ("h1",):
            el.name = "h2"
        if el.name == "h5" or el.name == "h6":
            el.name = "h4"
        if el.name not in KEEP_TAGS:
            el.unwrap()
            continue
        if el.name == "a":
            continue
        el.attrs = {}

    # פסקאות ריקות
    for el in root.find_all(["p", "li", "h2", "h3", "h4", "b", "i", "strong", "em"]):
        if not el.get_text(strip=True) and not el.find("br"):
            el.decompose()

    # קיצור: עד max_chars תווי טקסט, בגבול רכיב עליון.
    out = []
    total = 0
    truncated = False
    children = [c for c in root.children]
    for c in children:
        if isinstance(c, NavigableString):
            s = str(c).strip()
            if not s:
                continue
            frag = "<p>" + _escape(s) + "</p>"
            tl = len(s)
        else:
            frag = str(c)
            tl = len(c.get_text())
        if total and total + tl > max_chars:
            truncated = True
            break
        out.append(frag)
        total += tl
    # כותרת מקטע בסוף בלי תוכן אחריה — מיותרת.
    while out and re.match(r"^<h[234]>", out[-1]):
        out.pop()
    html_out = "".join(out)
    html_out = re.sub(r"\s+", " ", html_out)
    return html_out, truncated


def _escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# ------------------------------------------------------------------ ZIM


def _open_zim(path):
    from libzim.reader import Archive  # noqa: WPS433

    return Archive(path)


def _zim_entries(arc):
    getter = getattr(arc, "get_entry_by_id", None) or getattr(arc, "_get_entry_by_id")
    for i in range(arc.entry_count):
        try:
            yield getter(i)
        except Exception:  # noqa: BLE001
            continue


def _zim_is_article_path(path):
    # ZIM ישנים: A/כותרת ; חדשים: כותרת בלי namespace.
    if path.startswith(("-/", "I/", "M/", "X/", "W/", "_", "H/")):
        return False
    if path.endswith((".css", ".js", ".png", ".jpg", ".svg", ".webp", ".json", ".gif", ".ico")):
        return False
    return True


def _zim_title(entry):
    t = entry.title or entry.path
    if t.startswith("A/"):
        t = t[2:]
    return t.replace("_", " ").strip()


def zim_titles(path):
    arc = _open_zim(path)
    articles, redirects = [], {}
    n = 0
    for e in _zim_entries(arc):
        if not _zim_is_article_path(e.path):
            continue
        title = _zim_title(e)
        if e.is_redirect:
            try:
                target = _zim_title(e.get_redirect_entry())
            except Exception:  # noqa: BLE001
                continue
            if target != title:
                redirects[title] = target
            continue
        try:
            item = e.get_item()
        except Exception:  # noqa: BLE001
            continue
        if not item.mimetype.startswith("text/html"):
            continue
        content = bytes(item.content)
        text = content.decode("utf-8", "replace")
        dis = bool(DISAMBIG_RE.search(text))
        articles.append({"t": title, "len": len(content), "dis": dis, "rel": relevance(text)})
        n += 1
        if n % 20000 == 0:
            print(f"  … {n} ערכים", file=sys.stderr)
    return {"source": "zim:" + os.path.basename(path), "articles": articles, "redirects": redirects}


def zim_articles(path, wanted, max_chars):
    arc = _open_zim(path)
    by_title = {}
    for e in _zim_entries(arc):
        if e.is_redirect or not _zim_is_article_path(e.path):
            continue
        t = _zim_title(e)
        if t in wanted:
            by_title[t] = e
    for t in wanted:
        e = by_title.get(t)
        if e is None:
            print(f"  חסר ב-ZIM: {t}", file=sys.stderr)
            continue
        html = bytes(e.get_item().content).decode("utf-8", "replace")
        if DISAMBIG_RE.search(html):
            continue
        clean, truncated = clean_html(html, max_chars)
        yield {"t": t, "h": clean, "cut": truncated, "rel": relevance(clean)}


# ------------------------------------------------------------------ MediaWiki API


class Api:
    def __init__(self, url, delay=0.2):
        self.url = url
        self.delay = delay

    def get(self, **params):
        params.setdefault("format", "json")
        params.setdefault("formatversion", "2")
        q = urllib.parse.urlencode(params)
        req = urllib.request.Request(self.url + "?" + q, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "gzip"})
        for attempt in range(6):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = r.read()
                    if r.headers.get("Content-Encoding") == "gzip":
                        data = gzip.decompress(data)
                time.sleep(self.delay)
                return json.loads(data.decode("utf-8"))
            except Exception as ex:  # noqa: BLE001
                wait = 2 ** attempt
                print(f"  שגיאת API ({ex}); ניסיון חוזר בעוד {wait}s", file=sys.stderr)
                time.sleep(wait)
        raise RuntimeError("API לא זמין: " + self.url)

    def query_all(self, **params):
        params["action"] = "query"
        cont = {}
        while True:
            res = self.get(**params, **cont)
            yield res
            if "continue" not in res:
                break
            cont = res["continue"]


def api_titles(url):
    api = Api(url)
    articles, redirects = [], {}
    # כל הערכים עם אורך (prop=info נותן length).
    for res in api.query_all(generator="allpages", gapnamespace=0, gapfilterredir="nonredirects",
                             gaplimit="max", prop="info"):
        for p in res.get("query", {}).get("pages", []):
            articles.append({"t": p["title"], "len": p.get("length", 0), "dis": False})
        if len(articles) % 20000 < 500:
            print(f"  … {len(articles)} ערכים", file=sys.stderr)
    # כל ההפניות והיעדים שלהן.
    for res in api.query_all(generator="allpages", gapnamespace=0, gapfilterredir="redirects",
                             gaplimit="max", redirects=1):
        for r in res.get("query", {}).get("redirects", []):
            redirects[r["from"]] = r["to"]
    # דפי פירושונים — לפי קטגוריה (שמות אפשריים) ולפי pageprops.
    dis = set()
    for cat in ("קטגוריה:דפי פירושונים", "קטגוריה:פירושונים", "קטגוריה:דף פירושונים"):
        try:
            for res in api.query_all(list="categorymembers", cmtitle=cat, cmlimit="max", cmnamespace=0):
                for m in res.get("query", {}).get("categorymembers", []):
                    dis.add(m["title"])
        except RuntimeError:
            pass
    try:
        for res in api.query_all(list="pageswithprop", pwppropname="disambiguation", pwplimit="max"):
            for m in res.get("query", {}).get("pageswithprop", []):
                dis.add(m["title"])
    except RuntimeError:
        pass
    for a in articles:
        if a["t"] in dis:
            a["dis"] = True
    print(f"  פירושונים: {len(dis)}", file=sys.stderr)
    return {"source": "api:" + url, "articles": articles, "redirects": redirects}


def api_articles(url, wanted, max_chars, workers=4):
    api = Api(url, delay=0.1)

    def one(title):
        res = api.get(action="parse", page=title, prop="text|categories", redirects=1,
                      disableeditsection=1, disablelimitreport=1, disabletoc=1)
        if "parse" not in res:
            return None
        p = res["parse"]
        cats = [c.get("category", "") for c in p.get("categories", [])]
        html = p.get("text", "")
        if any("פירושונים" in c for c in cats) or DISAMBIG_RE.search(html):
            return None
        clean, truncated = clean_html(html, max_chars)
        return {"t": title, "h": clean, "cut": truncated, "rel": relevance(clean)}

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
        for i, r in enumerate(ex.map(one, wanted)):
            if r:
                yield r
            if i % 500 == 0:
                print(f"  … {i}/{len(wanted)}", file=sys.stderr)


# ------------------------------------------------------------------ main


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["titles", "articles"])
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--zim")
    src.add_argument("--api")
    ap.add_argument("--select", help="selected.json (לפקודת articles)")
    ap.add_argument("--out", required=True)
    ap.add_argument("--max-chars", type=int, default=20000, help="אורך טקסט מרבי לערך")
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()

    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    if a.command == "titles":
        data = zim_titles(a.zim) if a.zim else api_titles(a.api)
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        print(f"ערכים: {len(data['articles'])}, הפניות: {len(data['redirects'])}")
        return

    if not a.select:
        ap.error("articles דורש --select")
    with open(a.select, encoding="utf-8") as f:
        sel = json.load(f)
    wanted = [x["t"] for x in sel["articles"]]
    gen = zim_articles(a.zim, set(wanted), a.max_chars) if a.zim else api_articles(a.api, wanted, a.max_chars, a.workers)
    n = 0
    with open(a.out, "w", encoding="utf-8") as f:
        for rec in gen:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
    print(f"נכתבו {n} ערכים")


if __name__ == "__main__":
    main()
