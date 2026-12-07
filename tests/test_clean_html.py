"""בדיקות ניקוי ה-HTML של ערכי המכלול (build/michlol_source.py)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "build"))
import michlol_source as ms  # noqa: E402

SAMPLE = """
<html><body><div id="mw-content-text"><div class="mw-parser-output">
<table class="infobox"><tr><td>תיבה</td></tr></table>
<div class="hatnote">ערך זה עוסק ב...</div>
<p><b>תרומה</b> היא <a href="/wiki/%D7%9B%D7%94%D7%9F" title="כהן">מתנת כהונה</a>
<sup class="reference"><a href="#cite_note-1">[1]</a></sup> ראו <a class="external" href="https://x.org">אתר</a>.</p>
<h2><span class="mw-headline">דיניה</span><span class="mw-editsection">[עריכה]</span></h2>
<p style="color:red" onclick="x()"><strong class="error">שגיאת לואה: תוכן כפול</strong>שיעורה <i>אחד מחמישים</i>.</p>
<figure><img src="a.png"></figure>
<h2><span class="mw-headline">הערות שוליים</span></h2>
<ol class="references"><li>מקור</li></ol>
<h2>קישורים חיצוניים</h2><ul><li>קישור</li></ul>
</div></div></body></html>
"""


class CleanHtmlTest(unittest.TestCase):
    def test_clean(self):
        html, cut = ms.clean_html(SAMPLE)
        self.assertFalse(cut)
        self.assertIn("<b>תרומה</b>", html)
        self.assertIn('<a data-t="כהן">מתנת כהונה</a>', html)
        self.assertIn("<h2>דיניה</h2>", html)
        self.assertIn("<i>אחד מחמישים</i>", html)
        for bad in ("infobox", "תיבה", "[1]", "עריכה", "הערות שוליים", "מקור", "קישורים חיצוניים",
                    "style=", "onclick", "שגיאת לואה", "<img", "https://", "ערך זה עוסק"):
            self.assertNotIn(bad, html)
        self.assertIn("אתר", html)  # טקסט הקישור החיצוני נשאר

    def test_truncate(self):
        body = "".join("<p>%s</p>" % ("מילה " * 100) for _ in range(30))
        html, cut = ms.clean_html('<div class="mw-parser-output">%s</div>' % body, max_chars=2000)
        self.assertTrue(cut)
        self.assertLess(len(html), 3000)
        self.assertTrue(html.startswith("<p>"))

    def test_href_titles(self):
        self.assertEqual(ms._title_from_href("./קריאת_שמע"), "קריאת שמע")
        self.assertEqual(ms._title_from_href("/wiki/%D7%9B%D7%94%D7%9F#x"), "כהן")
        self.assertIsNone(ms._title_from_href("https://example.com/a"))
        self.assertIsNone(ms._title_from_href("./קטגוריה:הלכה"))
        self.assertIsNone(ms._title_from_href("#cite"))


if __name__ == "__main__":
    unittest.main()
