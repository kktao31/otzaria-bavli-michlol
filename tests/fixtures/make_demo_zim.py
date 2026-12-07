#!/usr/bin/env python3
"""
make_demo_zim.py — יוצר קובץ ZIM קטן בסגנון המכלול, לבדיקת צנרת הבנייה מקצה לקצה
(בלי גישה לאתר). התוכן נכתב לצורך הבדיקה בלבד ואינו מהמכלול.

    python3 tests/fixtures/make_demo_zim.py work/demo.zim
"""
import sys

from libzim.writer import Creator, Hint, Item, StringProvider


class Page(Item):
    def __init__(self, path, title, html):
        super().__init__()
        self._path, self._title, self._html = path, title, html

    def get_path(self):
        return self._path

    def get_title(self):
        return self._title

    def get_mimetype(self):
        return "text/html"

    def get_contentprovider(self):
        return StringProvider(self._html)

    def get_hints(self):
        return {Hint.FRONT_ARTICLE: True}


def page(title, body):
    return (
        "<!DOCTYPE html><html><head><title>%s</title><style>.x{}</style></head><body>"
        '<div id="mw-content-text"><div class="mw-parser-output">'
        '<table class="infobox"><tr><td>תיבת מידע</td></tr></table>'
        "%s"
        '<h2><span class="mw-headline">הערות שוליים</span></h2><ol class="references"><li>הערה</li></ol>'
        "</div></div></body></html>" % (title, body)
    )


P = "<p>{}</p>"
ARTICLES = {
    "קריאת שמע": P.format(
        "<b>קריאת שמע</b> היא מצוות עשה לקרוא בכל יום, בערב ובבוקר, את פרשת "
        '<a href="./שמע_ישראל">שמע ישראל</a>. זמנה של קריאת שמע של ערבית מתחיל משעת '
        '<a href="./צאת_הכוכבים">צאת הכוכבים</a>, ושל שחרית מהנץ החמה.<sup class="reference">[1]</sup>'
    ) + "<h2>זמנה</h2>" + P.format("נחלקו התנאים עד מתי זמנה בלילה: עד סוף האשמורה הראשונה, עד חצות או עד עלות השחר.") * 3,
    "כהן": P.format(
        "<b>כהן</b> הוא צאצא של <a href=\"./אהרן\">אהרן הכהן</a> בזכר. הכהנים עבדו בבית המקדש ואוכלים "
        '<a href="./תרומה">תרומה</a> וקדשים.'
    ) * 3,
    "תרומה": P.format(
        "<b>תרומה</b> (או תרומה גדולה) היא חלק מהיבול שמפרישים ונותנים לכהן. כהן שנטמא אינו אוכל בתרומה עד שיטבול ויעריב שמשו."
    ) * 3,
    "תפילת ערבית": P.format("<b>תפילת ערבית</b> היא התפילה הנאמרת בלילה. לפניה ואחריה נאמרות ברכות קריאת שמע.") * 3,
    "רבי אליעזר בן הורקנוס": P.format("<b>רבי אליעזר בן הורקנוס</b> היה תנא בדור השני, תלמידו של רבן יוחנן בן זכאי.") * 3,
    "רבן גמליאל דיבנה": P.format("<b>רבן גמליאל דיבנה</b> היה נשיא הסנהדרין ביבנה אחרי חורבן הבית השני.") * 3,
    "עלות השחר": P.format("<b>עלות השחר</b> הוא הזמן שבו מתחיל האור להאיר במזרח, לפני הנץ החמה.") * 3,
    "חצות הלילה": P.format("<b>חצות הלילה</b> היא אמצע הזמן שבין צאת הכוכבים לעלות השחר, או בין שקיעה לזריחה.") * 3,
    "צאת הכוכבים": P.format("<b>צאת הכוכבים</b> הוא הזמן שבו נראים שלושה כוכבים בינוניים.") * 3,
    "שמע ישראל": P.format("<b>שמע ישראל</b> הוא הפסוק הראשון של קריאת שמע.") * 3,
    "אהרן": P.format("<b>אהרן</b> היה אחיו של משה רבנו והכהן הגדול הראשון.") * 3,
    "טבילה": P.format("<b>טבילה</b> היא הכנסת הגוף או כלי למים כשרים לשם טהרה.") * 3,
    "משנה": P.format("<b>המשנה</b> היא חיבור הלכה שסידר רבי יהודה הנשיא.") * 3,
    "ברייתא": P.format("<b>ברייתא</b> היא משנה שלא נכללה במשנה שסידר רבי יהודה הנשיא.") * 3,
    "הקטרה": P.format("<b>הקטרה</b> היא שריפת חלקי הקרבן על המזבח.") * 3,
    "רב (אמורא)": P.format("<b>רב</b> (אבא אריכא) היה אמורא בדור הראשון ויסד את ישיבת סורא.") * 3,
    "שמואל (אמורא)": P.format("<b>שמואל</b> היה אמורא בדור הראשון בנהרדעא.") * 3,
    "שמואל (נביא)": P.format("<b>שמואל הנביא</b> היה שופט ונביא.") * 3,
    "שבת": P.format("<b>שבת</b> היא היום השביעי בשבוע, יום מנוחה.") * 3,
    "מעשה (סרט)": P.format("סרט.") * 10,
    "יוסף": P.format("<b>יוסף</b> היה בנו של יעקב אבינו.") * 3,
    "רב יוסף": P.format("<b>רב יוסף</b> היה אמורא בדור השלישי, ראש ישיבת פומבדיתא.") * 3,
    "קל וחומר": P.format("<b>קל וחומר</b> היא הראשונה משלוש עשרה מידות שהתורה נדרשת בהן.") * 3,
    "גזירה שווה": P.format("<b>גזירה שווה</b> היא מידה שבה לומדים דין ממקום למקום מכוח מילה משותפת.") * 3,
}
DISAMBIG = {
    "שמואל": '<p>האם התכוונתם ל...</p><ul><li><a href="./שמואל_(נביא)">שמואל הנביא</a></li></ul>'
             '<div id="disambig">דף פירושונים</div>',
}
REDIRECTS = {
    "רבי אליעזר": "רבי אליעזר בן הורקנוס",
    "רבן גמליאל": "רבן גמליאל דיבנה",
    "קריאת שמע של ערבית": "קריאת שמע",
    "כוהן": "כהן",
    "ערבית": "תפילת ערבית",
    "גזירה שוה": "גזירה שווה",
}


def main(out):
    with Creator(out).config_indexing(False, "heb") as c:
        c.set_mainpath("קריאת_שמע")
        for k, v in {"Title": "Demo Michlol", "Language": "heb", "Creator": "test",
                     "Publisher": "test", "Description": "demo", "Name": "demo", "Date": "2026-01-01"}.items():
            c.add_metadata(k, v)
        for title, body in {**ARTICLES, **DISAMBIG}.items():
            c.add_item(Page(title.replace(" ", "_"), title, page(title, body)))
        for src, dst in REDIRECTS.items():
            c.add_redirection(src.replace(" ", "_"), src, dst.replace(" ", "_"), {Hint.FRONT_ARTICLE: True})


if __name__ == "__main__":
    main(sys.argv[1])
