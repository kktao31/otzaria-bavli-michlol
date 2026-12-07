#!/usr/bin/env node
/*
 * make_daf_json.js — ממזג את תוצאות הבדיקה (reviewed.json) ואת כללי ההוספה (additions.tsv)
 * לקובץ הקישורים המאושרים של המסכת: ai-links/<מסכת>.json
 *
 *   node ai-links/tools/make_daf_json.js --text <מסכת.txt> --reviewed reviewed.json \
 *        --additions additions.tsv --masechet ברכות --from-line 2 --to-line 561 \
 *        --reviewer "<שם המודל>" --out ai-links/ברכות.json
 *
 * כללים שנאכפים כאן:
 *   א. כמה ערכים מתאימים לאותו ביטוי — נשמרים כולם ("articles" עם כמה ערכים), וכולם נפתחים.
 *   ב. ערך מקושר פעם אחת בלבד בכל דף (שני העמודים יחד) — ההופעה הראשונה.
 * הקובץ הקיים מתעדכן: דפים שכבר יש בו נשמרים, הדפים בטווח נכתבים מחדש.
 */
'use strict';
const fs = require('fs');
const a = {};
for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const nn = (s) => s.replace(/[\u0591-\u05C7]/g, '');
const plainOf = (l) => nn(l.replace(/<[^>]*>/g, ''));
const lines = fs.readFileSync(a.text, 'utf8').split('\n');
const from = Number(a['from-line']), to = Number(a['to-line']);
const dafOf = (amud) => amud.replace(/^דף\s*/, '').replace(/[.:]\s*$/, '').trim();

// שלב 1: כל הקישורים (אחרי הבדיקה) עם מיקום בטקסט המנוקה
const cands = [];
const reviewed = JSON.parse(fs.readFileSync(a.reviewed, 'utf8'));
for (const r of reviewed) {
  if (r.status === 'removed') continue;
  const L = lines[r.line - 1].replace(/<[^>]*>/g, '');
  const p = nn(L.slice(0, r.start)).length;
  cands.push({ line: r.line, amud: r.daf, pos: p, text: nn(r.surface), articles: [r.title], src: r.status === 'replaced' ? 'ai-fixed' : 'auto+ai' });
}
// שלב 2: כללי הוספה לפי הקשר
let amud = '';
const amudOfLine = {};
for (let i = 0; i < lines.length; i++) { const h = lines[i].match(/^<h2>(.*)<\/h2>/); if (h) amud = h[1]; amudOfLine[i + 1] = amud; }
const rules = fs.readFileSync(a.additions, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
  const [re, arts, note] = l.split('\t');
  return { re: new RegExp(re, 'g'), articles: arts.split(';').map((s) => s.trim()).filter(Boolean), note: note || '' };
});
for (let ln = from; ln <= to; ln++) {
  if (/^<h[12]>/.test(lines[ln - 1])) continue;
  const P = plainOf(lines[ln - 1]);
  for (const rule of rules) {
    rule.re.lastIndex = 0;
    let m;
    while ((m = rule.re.exec(P))) {
      if (!m[0]) { rule.re.lastIndex++; continue; }
      // ביטוי חדש מחליף קישורים חופפים קצרים ממנו
      for (let k = cands.length - 1; k >= 0; k--) {
        const c = cands[k];
        if (c.line === ln && c.pos < m.index + m[0].length && m.index < c.pos + c.text.length) cands.splice(k, 1);
      }
      cands.push({ line: ln, amud: amudOfLine[ln], pos: m.index, text: m[0], articles: rule.articles.slice(), src: 'ai-context' });
    }
  }
}
// שלב 3: מיון, מספר הופעה של הביטוי בתוך הדף, כלל ב׳
cands.sort((x, y) => x.line - y.line || x.pos - y.pos);
const out = {};
const occ = {};
const seen = {};
for (const c of cands) {
  const daf = dafOf(c.amud);
  const P = plainOf(lines[c.line - 1]);
  // מספר ההופעה של הטקסט בדף עד המקום הזה (כולל)
  const key = daf + '\u0001' + c.text;
  if (!(key in occ)) occ[key] = { line: 0, count: 0 };
  let n = 0, idx = -1;
  // סופרים מתחילת הדף
  let count = 0;
  for (let ln = from; ln <= c.line; ln++) {
    if (dafOf(amudOfLine[ln] || '') !== daf || /^<h[12]>/.test(lines[ln - 1])) continue;
    const T = plainOf(lines[ln - 1]);
    let i = -1;
    while ((i = T.indexOf(c.text, i + 1)) !== -1) {
      if (ln === c.line && i > c.pos) break;
      count++;
      if (ln === c.line && i === c.pos) { n = count; idx = i; break; }
    }
  }
  if (!n) continue;
  seen[daf] = seen[daf] || new Set();
  const arts = c.articles.filter((t) => !seen[daf].has(t));
  if (!arts.length) continue; // כלל ב׳
  arts.forEach((t) => seen[daf].add(t));
  (out[daf] = out[daf] || []).push({ text: c.text, occ: n, articles: arts, src: c.src });
}
const file = a.out;
const doc = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { masechet: a.masechet, schema: 1, dafim: {} };
for (const [daf, links] of Object.entries(out)) {
  doc.dafim[daf] = { status: 'reviewed', reviewer: a.reviewer || '', date: new Date().toISOString().slice(0, 10), links };
}
fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n');
const total = Object.values(out).reduce((s, l) => s + l.length, 0);
console.log(`נכתבו ${Object.keys(out).length} דפים, ${total} קישורים → ${file}`);
