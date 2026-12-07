#!/usr/bin/env node
// מדפיס את טווח השורות של דפים בקובץ המסכת (לפי כותרות <h2>דף X.</h2>).
//   node ai-links/tools/lines_for.js <מסכת.txt> <מדף> <עד דף>     למשל: ... ברכות.txt יב כא
// הפלט: from-line ו-to-line (כולל שני העמודים של הדף האחרון).
'use strict';
const fs = require('fs');
const [, , txt, from, to] = process.argv;
const lines = fs.readFileSync(txt, 'utf8').split('\n');
let start = 0, end = 0, inRange = false;
for (let i = 0; i < lines.length; i++) {
  const h = lines[i].match(/^<h2>דף\s*(.+?)[.:]\s*<\/h2>/);
  if (!h) continue;
  const d = h[1].trim();
  if (d === from && !start) { start = i + 1; inRange = true; }
  else if (inRange && d !== to && end === 0 && seenTo) { end = i; break; }
  if (d === to) var seenTo = true;
}
if (!start) { console.error('לא נמצא הדף ' + from); process.exit(1); }
if (!end) end = lines.length;
console.log(`--from-line ${start} --to-line ${end}`);
