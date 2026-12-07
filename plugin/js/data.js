/*
 * data.js — טעינת נתוני המכלול שבחבילה, לפי דרישה ובלי רשת.
 *
 * קובצי הנתונים הם סקריפטים (data/index.js, data/a/<n>.js) שקוראים ל-
 * MichlolData.index(...) / MichlolData.shard(n, ...) עם JSON דחוס ב-gzip
 * ומקודד ב-base64. טוענים אותם ב-<script>, שעובד גם מ-file:// (שם fetch אינו אמין).
 */
(function (root) {
  'use strict';

  const pending = new Map(); // key → {resolve, reject}
  const cache = new Map(); // shard → Promise<object>
  let indexPromise = null;

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function gunzipJson(b64) {
    const bytes = b64ToBytes(b64);
    let text;
    if (typeof DecompressionStream === 'function') {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      text = await new Response(stream).text();
    } else if (root.fflate) {
      text = new TextDecoder('utf-8').decode(root.fflate.gunzipSync(bytes));
    } else {
      throw new Error('אין תמיכה בפריסת gzip בדפדפן הזה');
    }
    return JSON.parse(text);
  }

  function loadScript(src, key) {
    return new Promise((resolve, reject) => {
      pending.set(key, { resolve, reject });
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onerror = () => {
        pending.delete(key);
        s.remove();
        reject(new Error('missing:' + src));
      };
      s.onload = () => s.remove();
      document.head.appendChild(s);
    });
  }

  function settle(key, b64) {
    const p = pending.get(key);
    if (!p) return;
    pending.delete(key);
    gunzipJson(b64).then(p.resolve, p.reject);
  }

  const MichlolData = {
    /** נקרא מתוך data/index.js */
    index(b64) { settle('index', b64); },
    /** נקרא מתוך data/a/<n>.js */
    shard(n, b64) { settle('shard:' + n, b64); },
    /** נקרא מתוך data/curated.js — הקישורים שנבדקו בבינה מלאכותית (ai-links/) */
    curated(b64) { settle('curated', b64); },

    /** הקישורים המאושרים: { schema, m: { מסכת: { דף: [[טקסט, הופעה, [מזהים]], ...] } } }, או null כשאין. */
    loadCurated() {
      return loadScript('data/curated.js', 'curated').catch(() => null);
    },

    /** טעינת המילון. נכשל ב-Error('missing:...') כשאין חבילת נתונים. */
    loadIndex() {
      if (!indexPromise) {
        indexPromise = loadScript('data/index.js', 'index');
        indexPromise.catch(() => { indexPromise = null; });
      }
      return indexPromise;
    },

    /** ערך לפי מזהה: { id, title, html, truncated } */
    async loadArticle(index, id) {
      const meta = index.articles[id];
      if (!meta) throw new Error('ערך לא קיים: ' + id);
      const shard = meta[1];
      if (!cache.has(shard)) {
        const p = loadScript('data/a/' + shard + '.js', 'shard:' + shard);
        cache.set(shard, p);
        p.catch(() => cache.delete(shard));
      }
      const data = await cache.get(shard);
      const rec = data[id];
      if (!rec) throw new Error('ערך חסר ברסיס: ' + id);
      return { id, title: rec[0], html: rec[1], truncated: !!rec[2] };
    },

    _gunzipJson: gunzipJson,
  };

  root.MichlolData = MichlolData;
})(typeof self !== 'undefined' ? self : this);
