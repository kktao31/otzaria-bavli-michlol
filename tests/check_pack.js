#!/usr/bin/env node
/*
 * check_pack.js — בודק חבילת נתונים שנבנתה: נטענת, מקשרת את דוגמאות ברכות ב.,
 * והערכים נקיים (בלי תיבות מידע והערות שוליים).
 *   node tests/check_pack.js plugin/data [--strict]
 * --strict: גם דורש שכל ארבע הדוגמאות יקושרו (לחבילה האמיתית).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const assert = require('assert');
const M = require('../plugin/js/matcher.js');

const dir = process.argv[2] || 'plugin/data';

function evalData(file) {
  let captured = null;
  const MichlolData = {
    index: (b64) => { captured = b64; },
    shard: (_n, b64) => { captured = b64; },
  };
  // eslint-disable-next-line no-new-func
  new Function('MichlolData', fs.readFileSync(file, 'utf8'))(MichlolData);
  return JSON.parse(zlib.gunzipSync(Buffer.from(captured, 'base64')).toString('utf8'));
}

const index = evalData(path.join(dir, 'index.js'));
assert.ok(index.articles.length > 0, 'אין ערכים');
assert.ok(index.terms.length > 0, 'אין מונחים');
const m = new M.Matcher(index);

const line = 'מֵאֵימָתַי קוֹרִין אֶת שְׁמַע בָּעֲרָבִין? מִשָּׁעָה שֶׁהַכֹּהֲנִים נִכְנָסִים לֶאֱכוֹל בִּתְרוּמָתָן.';
const found = m.findInText(line).map((x) => [line.slice(x.start, x.end), m.title(x.id)]);
console.log('ברכות ב.:', found.map((f) => f.join(' → ')).join(' | '));
const expected = [
  ['קוֹרִין אֶת שְׁמַע', /קריאת שמע/],
  ['בָּעֲרָבִין', /ערבית/],
  ['שֶׁהַכֹּהֲנִים', /^כה?ו?הן/],
  ['בִּתְרוּמָתָן', /^תרומה/],
];
let ok = 0;
for (const [surface, re] of expected) {
  const f = found.find((x) => x[0] === surface);
  if (f && re.test(f[1])) ok++;
  else console.log(`  לא קושר כמצופה: ${surface}`);
}
if (process.argv.includes('--strict')) assert.strictEqual(ok, expected.length, 'דוגמאות ברכות ב. לא קושרו כולן');
else assert.ok(ok >= 3, 'דוגמאות ברכות ב. לא קושרו');

// כל הרסיסים נטענים, והערכים נקיים.
const shards = fs.readdirSync(path.join(dir, 'a')).filter((f) => f.endsWith('.js'));
let n = 0;
for (const f of shards) {
  const data = evalData(path.join(dir, 'a', f));
  for (const [id, rec] of Object.entries(data)) {
    n++;
    assert.strictEqual(index.articles[id][0], rec[0], 'כותרת לא תואמת');
    assert.ok(!/<table|<[^>]*\sclass=|<script|<img|<style|שגיאת לואה/i.test(rec[1]), 'HTML לא נקי: ' + rec[0]);
  }
}
assert.strictEqual(n, index.articles.length, 'מספר הערכים ברסיסים');
console.log(`תקין: ${index.articles.length} ערכים, ${index.terms.length} מונחים, ${shards.length} רסיסים.`);
