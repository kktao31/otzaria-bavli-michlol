/*
 * bavli.js — קריאת טקסט הבבלי של אוצריא (קובצי txt מ-otzaria-library) בזמן בנייה.
 * כל קובץ: שורה לכל קטע, כותרות <h1>/<h2>, ובתוך השורות תגיות HTML פשוטות.
 */
'use strict';

const fs = require('fs');
const path = require('path');

/** 37 המסכתות שיש להן גמרא בבלית, כפי ששמן מופיע באוצריא. */
const MASECHTOT = [
  'ברכות', 'שבת', 'עירובין', 'פסחים', 'שקלים', 'יומא', 'סוכה', 'ביצה', 'ראש השנה',
  'תענית', 'מגילה', 'מועד קטן', 'חגיגה', 'יבמות', 'כתובות', 'נדרים', 'נזיר', 'סוטה',
  'גיטין', 'קידושין', 'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'מכות', 'שבועות',
  'עבודה זרה', 'הוריות', 'זבחים', 'מנחות', 'חולין', 'בכורות', 'ערכין', 'תמורה',
  'כריתות', 'מעילה', 'תמיד', 'נדה',
];

function stripTags(html) {
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** כל קובצי ה-txt בתיקייה (רקורסיבי). */
function* readBavli(dir) {
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) stack.push(p);
      else if (ent.name.endsWith('.txt')) {
        yield { name: ent.name.replace(/\.txt$/, ''), lines: fs.readFileSync(p, 'utf8').split('\n') };
      }
    }
  }
}

module.exports = { MASECHTOT, stripTags, readBavli };
