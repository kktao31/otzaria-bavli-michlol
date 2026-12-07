#!/usr/bin/env node
/*
 * curated_links.js — מכניס לחבילת הנתונים את הקישורים המאושרים (ai-links/*.json).
 *
 *   node build/curated_links.js [--data plugin/data] [--links ai-links]
 *
 * 1. ערכים מ-ai-links/articles/*.jsonl שחסרים בחבילה נוספים לה (רסיס חדש), עם קישורים פנימיים.
 * 2. נכתב plugin/data/curated.js: לכל מסכת ודף — [טקסט בלי ניקוד, מספר הופעה בדף, [מזהי ערכים]].
 * 3. כל ערך שמופיע בקישורים חייב להיות בחבילה — אחרת הבנייה נכשלת ומודפסת רשימת החסרים.
 * בטוח להריץ שוב (ערכים שכבר נוספו לא נוספים שוב).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const args = { data: 'plugin/data', links: 'ai-links' };
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];

const readPacked = (file) => {
  let b64 = null;
  new Function('MichlolData', fs.readFileSync(file, 'utf8'))({ index: (b) => { b64 = b; }, shard: (_n, b) => { b64 = b; } });
  return JSON.parse(zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8'));
};
const b64gz = (obj) => zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 9 }).toString('base64');
const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const indexFile = path.join(args.data, 'index.js');
if (!fs.existsSync(indexFile)) { console.error('חסר ' + indexFile + ' — יש לבנות קודם את חבילת הנתונים.'); process.exit(1); }
const index = readPacked(indexFile);
const ids = new Map(index.articles.map((a, i) => [a[0], i]));

// 1. ערכים נוספים
const extra = [];
const artDir = path.join(args.links, 'articles');
if (fs.existsSync(artDir)) {
  for (const f of fs.readdirSync(artDir).filter((x) => x.endsWith('.jsonl')).sort()) {
    for (const line of fs.readFileSync(path.join(artDir, f), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      if (ids.has(r.t) || extra.some((e) => e.t === r.t)) continue;
      extra.push(r);
    }
  }
}
if (extra.length) {
  const shards = fs.readdirSync(path.join(args.data, 'a')).map((f) => Number(f.replace(/\.js$/, ''))).filter((n) => !isNaN(n));
  let shard = Math.max(-1, ...shards) + 1;
  for (const r of extra) { ids.set(r.t, index.articles.length); index.articles.push([r.t, shard]); }
  const recs = {};
  for (const r of extra) {
    const html = r.h.replace(/<a data-t="([^"]*)">([\s\S]*?)<\/a>/g, (_m, t, text) => {
      const tid = ids.get(t.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
      return tid === undefined ? text : `<a data-a="${tid}" title="${escapeAttr(index.articles[tid][0])}">${text}</a>`;
    });
    recs[ids.get(r.t)] = r.cut ? [r.t, html, 1] : [r.t, html];
  }
  fs.writeFileSync(path.join(args.data, 'a', `${shard}.js`), `MichlolData.shard(${shard},"${b64gz(recs)}");\n`);
  fs.writeFileSync(indexFile, `MichlolData.index("${b64gz(index)}");\n`);
}

// 2. הקישורים המאושרים
const out = { schema: 1, m: {} };
const missing = new Set();
let links = 0, dafim = 0;
for (const f of fs.readdirSync(args.links).filter((x) => x.endsWith('.json')).sort()) {
  const doc = JSON.parse(fs.readFileSync(path.join(args.links, f), 'utf8'));
  const m = (out.m[doc.masechet] = out.m[doc.masechet] || {});
  for (const [daf, d] of Object.entries(doc.dafim)) {
    if (d.status !== 'reviewed') continue;
    dafim++;
    m[daf] = d.links.map((l) => {
      const aids = l.articles.map((t) => { if (!ids.has(t)) missing.add(t); return ids.get(t); });
      links++;
      return [l.text, l.occ, aids];
    });
  }
}
if (missing.size) {
  console.error('ערכים שמופיעים בקישורים אך חסרים בחבילה (יש להוסיף ל-ai-links/articles/):\n  ' + [...missing].join('\n  '));
  process.exit(1);
}
fs.writeFileSync(path.join(args.data, 'curated.js'), `MichlolData.curated("${b64gz(out)}");\n`);
console.log(`קישורים מאושרים: ${links} ב-${dafim} דפים · ערכים שנוספו לחבילה: ${extra.length}`);
