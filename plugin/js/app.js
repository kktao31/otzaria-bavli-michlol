/*
 * app.js — "בבלי-מכלול": הבבלי של אוצריא עם קישורים לערכי המכלול.
 *
 * שני מצבים, לפי plugin.boot:
 *   • קורא משובץ (payload.reader.embedded) — התוסף מוצג במקום אזור הטקסט בכרטיסיית
 *     ספר של אוצריא. מסכת בבלי מוצגת עם קישורים; ספר אחר מועבר לקורא הרגיל
 *     (או מוצג כטקסט רגיל, לפי ההגדרה).
 *   • לשונית כלי — מסך פתיחה: בחירת מסכת, הפעלה כקורא ברירת מחדל, חיפוש במכלול.
 *
 * הטקסט נקרא מאוצריא (library.getBookContent); הקישורים מחושבים כאן בזמן ריצה
 * (js/matcher.js) מול מילון שבחבילה (data/). אין שום גישת רשת.
 */
(function () {
  'use strict';

  const MASECHTOT = [
    'ברכות', 'שבת', 'עירובין', 'פסחים', 'יומא', 'סוכה', 'ביצה', 'ראש השנה',
    'תענית', 'מגילה', 'מועד קטן', 'חגיגה', 'יבמות', 'כתובות', 'נדרים', 'נזיר', 'סוטה',
    'גיטין', 'קידושין', 'בבא קמא', 'בבא מציעא', 'בבא בתרא', 'סנהדרין', 'מכות', 'שבועות',
    'עבודה זרה', 'הוריות', 'זבחים', 'מנחות', 'חולין', 'בכורות', 'ערכין', 'תמורה',
    'כריתות', 'מעילה', 'תמיד', 'נדה',
  ];
  const CHUNK = 5000; // מקסימום של getBookContent
  const WAVE = 6; // בקשות במקביל לאותו ספר
  const SETTINGS_KEY = 'settings';
  const DEFAULT_SETTINGS = {
    links: true, // הצגת קישורים
    firstOnly: true, // קישור רק בהופעה הראשונה של ערך בכל עמוד
    autoNative: true, // ספר שאינו בבלי → הקורא הרגיל
    paneOpen: false,
    paneWidth: 38, // אחוזים
  };

  const MM = window.MichlolMatcher;
  const $ = (id) => document.getElementById(id);
  const el = {
    title: $('title'), subtitle: $('subtitle'), masechet: $('masechet'),
    btnLinks: $('btn-links'), btnSearch: $('btn-search'), btnPane: $('btn-pane'),
    btnSettings: $('btn-settings'), menu: $('settings-menu'),
    optLinks: $('opt-links'), optFirst: $('opt-first'), optNative: $('opt-native'),
    btnDefault: $('btn-default-reader'), btnNative: $('btn-native'), dataInfo: $('data-info'),
    workspace: $('workspace'), textArea: $('text-area'), home: $('home'), book: $('book'),
    splitter: $('splitter'), pane: $('pane'), paneBody: $('pane-body'),
    paneBack: $('pane-back'), paneForward: $('pane-forward'), paneSearch: $('pane-search'),
    panePage: $('pane-page'), paneClose: $('pane-close'),
  };

  const state = {
    hasHost: typeof window.Otzaria === 'object' && window.Otzaria !== null,
    reader: null, // payload.reader במצב משובץ
    settings: Object.assign({}, DEFAULT_SETTINGS),
    index: null,
    matcher: null,
    dataError: null,
    searchList: null,
    book: null,
    loadToken: 0,
    history: [],
    hIndex: -1,
    activeLink: null,
    defaultReader: null,
  };

  // ------------------------------------------------------------------ גשר

  async function call(method, payload) {
    if (!state.hasHost) throw Object.assign(new Error('אוצריא אינה זמינה'), { code: 'no_host' });
    const r = await window.Otzaria.call(method, payload || {});
    if (!r || !r.success) {
      const err = new Error((r && r.error && r.error.message) || method);
      err.code = r && r.error && r.error.code;
      throw err;
    }
    return r.data;
  }

  function identityOf(src) {
    const out = {};
    for (const k of ['bookUid', 'id', 'bookId', 'type', 'source']) {
      if (src[k] !== undefined && src[k] !== null) out[k] = src[k];
    }
    if (!out.bookId && src.title) out.bookId = src.title;
    return out;
  }

  function sameBook(a, b) {
    if (!a || !b) return false;
    if (a.bookUid && b.bookUid) return a.bookUid === b.bookUid;
    return (a.bookId || a.title) === (b.bookId || b.title);
  }

  function toast(message, kind) {
    const method = kind === 'error' ? 'ui.showError' : kind === 'success' ? 'ui.showSuccess' : 'ui.showMessage';
    call(method, { message }).catch(() => {});
  }

  // ------------------------------------------------------------------ הגדרות

  async function loadSettings() {
    try {
      const saved = await call('storage.get', { key: SETTINGS_KEY });
      if (saved && typeof saved === 'object') Object.assign(state.settings, saved);
    } catch (_) { /* ברירות מחדל */ }
  }

  let saveTimer = null;
  function saveSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      call('storage.set', { key: SETTINGS_KEY, value: state.settings }).catch(() => {});
    }, 300);
  }

  function applySettingsUi() {
    const s = state.settings;
    el.optLinks.checked = s.links;
    el.optFirst.checked = s.firstOnly;
    el.optNative.checked = s.autoNative;
    el.btnLinks.setAttribute('aria-pressed', String(s.links));
    el.book.classList.toggle('links-off', !s.links);
    document.documentElement.style.setProperty('--pane-width', s.paneWidth + '%');
  }

  // ------------------------------------------------------------------ נתונים

  async function loadData() {
    try {
      const index = await window.MichlolData.loadIndex();
      state.index = index;
      state.matcher = new MM.Matcher(index);
      state.curated = await window.MichlolData.loadCurated();
      el.dataInfo.textContent =
        `${index.articles.length.toLocaleString('he')} ערכים, ${index.terms.length.toLocaleString('he')} מונחים · ` +
        `${index.source || 'המכלול'} · נבנה ${index.built || ''}`;
    } catch (e) {
      state.dataError = String(e && e.message || e).startsWith('missing:') ? 'missing' : 'broken';
      el.dataInfo.textContent = state.dataError === 'missing'
        ? 'חבילת נתוני המכלול חסרה בתוסף זה.'
        : 'שגיאה בטעינת נתוני המכלול.';
    }
  }

  function buildSearchList() {
    if (state.searchList || !state.index) return state.searchList;
    const list = [];
    const seen = new Set();
    state.index.articles.forEach(([title], id) => {
      const key = MM.normalizePhrase(title);
      list.push({ key, id, label: title, alias: '' });
      seen.add(key + '|' + id);
    });
    for (const [phrase, id] of state.index.terms) {
      if (seen.has(phrase + '|' + id)) continue;
      seen.add(phrase + '|' + id);
      list.push({ key: phrase, id, label: state.index.articles[id][0], alias: phrase });
    }
    state.searchList = list;
    return list;
  }

  function searchArticles(query, limit) {
    const list = buildSearchList();
    if (!list) return [];
    const q = MM.normalizePhrase(query);
    if (!q) return [];
    const qs = MM.skeleton(q.replace(/ /g, ''));
    const scored = [];
    const best = new Map();
    for (const item of list) {
      let score = -1;
      if (item.key === q) score = 0;
      else if (item.key.startsWith(q)) score = 1;
      else if (item.key.includes(' ' + q)) score = 2;
      else if (item.key.includes(q)) score = 3;
      else if (qs.length >= 3 && MM.skeleton(item.key.replace(/ /g, '')).includes(qs)) score = 4;
      if (score < 0) continue;
      if (item.alias) score += 0.5;
      const prev = best.get(item.id);
      if (prev === undefined || score < prev.score) best.set(item.id, { score, item });
    }
    for (const v of best.values()) scored.push(v);
    scored.sort((a, b) => a.score - b.score || a.item.label.length - b.item.label.length);
    return scored.slice(0, limit || 60).map((x) => x.item);
  }

  // ------------------------------------------------------------------ טעינת ספר

  function stripTags(html) {
    return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  }

  const tpl = document.createElement('template');
  function sanitizeInto(div, html) {
    tpl.innerHTML = html;
    const frag = tpl.content;
    frag.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach((n) => n.remove());
    frag.querySelectorAll('*').forEach((n) => {
      for (const a of Array.from(n.attributes)) {
        if (/^on/i.test(a.name) || a.name === 'href' || a.name === 'src' || a.name === 'style') n.removeAttribute(a.name);
      }
    });
    div.replaceChildren(frag);
  }

  /** קריאת ספר מאוצריא בגלים מקבילים, הצגה הדרגתית. */
  async function loadBook(identity, opts) {
    const token = ++state.loadToken;
    const book = {
      identity,
      title: opts.title || identity.bookId || '',
      linked: !!opts.linked,
      display: !!opts.display,
      source: [], // HTML של כל שורת מקור
      els: [],
      section: [], // תווית העמוד (דף ב.) של כל שורה
      matches: [],
      annotated: [],
      seen: new Set(),
      cocc: new Map(), // ספירת הופעות של ביטויים מאושרים בכל דף
      curSection: '',
      tail: '',
      done: false,
      target: Number.isInteger(opts.target) ? opts.target : null,
      lastReported: -1,
    };
    state.book = book;
    el.home.hidden = true;
    el.book.replaceChildren();
    const progress = document.createElement('div');
    progress.className = 'progress';
    progress.style.transform = 'scaleX(0.02)';
    el.book.before(progress);
    setTitle(book.title, book.linked ? (state.dataError ? 'טקסט בלבד — נתוני המכלול חסרים' : 'טוען…') : 'טקסט בלבד');

    let offset = 0;
    let received = 0;
    try {
      while (!book.done) {
        const reqs = [];
        for (let k = 0; k < WAVE; k++) {
          const payload = Object.assign({}, identity, { offset: offset + k * CHUNK, limit: CHUNK });
          if (book.display) payload.textReaderDisplay = true;
          reqs.push(call('library.getBookContent', payload));
        }
        const parts = await Promise.all(reqs);
        if (token !== state.loadToken) return;
        let text = '';
        for (const part of parts) {
          const s = typeof part === 'string' ? part : '';
          text += s;
          if (s.length < CHUNK) { book.done = true; break; }
        }
        offset += WAVE * CHUNK;
        received += text.length;
        appendText(book, text);
        progress.style.transform = `scaleX(${Math.min(0.95, 0.05 + received / 2.5e6)})`;
      }
    } catch (e) {
      if (token !== state.loadToken) return;
      showStatus(`שגיאה בקריאת הספר מאוצריא: ${e.message || e}`, true);
      progress.remove();
      return;
    }
    progress.remove();
    if (book.target !== null) scrollToLine(book.target, true);
    onScroll();
    updateSubtitle();
  }

  function appendText(book, text) {
    const all = book.tail + text;
    const parts = all.split('\n');
    book.tail = book.done ? '' : parts.pop();
    const startIdx = book.source.length;
    const frag = document.createDocumentFragment();
    for (const html of parts) {
      const i = book.source.length;
      book.source.push(html);
      const div = document.createElement('div');
      div.className = 'line';
      div.dataset.i = i;
      sanitizeInto(div, html);
      const h = html.match(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/i);
      if (h && h[1] !== '1') book.curSection = stripTags(h[2]);
      book.section.push(book.curSection);
      book.els.push(div);
      book.annotated.push(false);
      book.matches.push(computeMatches(book, i, div, h));
      frag.appendChild(div);
    }
    el.book.appendChild(frag);
    for (let i = startIdx; i < book.els.length; i++) observer.observe(book.els[i]);
    if (book.target !== null && book.target < book.source.length) {
      scrollToLine(book.target, true);
      book.target = null;
    }
  }

  /** "דף ב." / "דף ב:" → "ב" — מפתח הדף (שני העמודים יחד). */
  function dafKey(section) {
    return String(section || '').replace(/^דף\s*/, '').replace(/[.:]\s*$/, '').trim();
  }

  /** הקישורים המאושרים (ai-links) לדף הזה, אם נבדק. */
  function curatedFor(book, i) {
    const m = state.curated && state.curated.m && state.curated.m[book.title];
    return m ? m[dafKey(book.section[i])] || null : null;
  }

  /**
   * קישורים מאושרים: כל רשומה היא [טקסט בלי ניקוד, מספר ההופעה שלו בדף, [מזהי ערכים]].
   * סופרים את ההופעות לפי סדר השורות בדף, ומקשרים רק את ההופעה שנבחרה.
   */
  function curatedMatches(book, i, list, text) {
    const map = [];
    let norm = '';
    for (let k = 0; k < text.length; k++) {
      const c = text.charCodeAt(k);
      if (c >= 0x0591 && c <= 0x05c7) continue; // ניקוד וטעמים — כמו בבנייה
      map.push(k);
      norm += text[k];
    }
    const daf = dafKey(book.section[i]);
    const out = [];
    for (const [t, occ, ids] of list) {
      const key = daf + '\u0001' + t;
      let n = book.cocc.get(key) || 0;
      let p = -1;
      while ((p = norm.indexOf(t, p + 1)) !== -1) {
        n++;
        if (n === occ) {
          const valid = ids.filter((x) => typeof x === 'number');
          if (valid.length) out.push({ start: map[p], end: map[p + t.length - 1] + 1, id: valid[0], ids: valid });
        }
      }
      book.cocc.set(key, n);
    }
    out.sort((a, b) => a.start - b.start);
    const clean = [];
    for (const m of out) if (!clean.length || m.start >= clean[clean.length - 1].end) clean.push(m);
    return clean.length ? clean : null;
  }

  function computeMatches(book, i, div, heading) {
    if (!book.linked || !state.matcher || heading) return null;
    const text = div.textContent;
    const cur = curatedFor(book, i);
    if (cur) return curatedMatches(book, i, cur, text);
    const found = state.matcher.findInText(text);
    if (!found.length) return null;
    const out = [];
    for (const m of found) {
      const key = dafKey(book.section[i]) + '\u0001' + m.id; // כלל: ערך פעם אחת בכל דף
      if (state.settings.firstOnly && book.seen.has(key)) continue;
      book.seen.add(key);
      out.push(m);
    }
    return out.length ? out : null;
  }

  /** חישוב מחדש של כל הקישורים (שינוי הגדרה / טעינת המילון אחרי הטקסט). */
  function relinkAll() {
    const book = state.book;
    if (!book) return;
    book.seen = new Set();
    book.cocc = new Map();
    for (let i = 0; i < book.source.length; i++) {
      const div = book.els[i];
      if (book.annotated[i]) sanitizeInto(div, book.source[i]);
      book.annotated[i] = false;
      const heading = /<h[1-3][^>]*>/i.test(book.source[i]);
      book.matches[i] = computeMatches(book, i, div, heading);
    }
    for (const div of book.els) { observer.unobserve(div); observer.observe(div); }
  }

  /** עטיפת טווחי ההתאמה בשורה בקישורים (רק כשהשורה קרובה לתצוגה). */
  function annotate(i) {
    const book = state.book;
    if (!book || book.annotated[i]) return;
    book.annotated[i] = true;
    const ms = book.matches[i];
    if (!ms) return;
    const div = book.els[i];
    for (let k = ms.length - 1; k >= 0; k--) wrapRange(div, ms[k].start, ms[k].end, ms[k].id, ms[k].ids);
  }

  function wrapRange(root, start, end, id, ids) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let pos = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = n.nodeValue.length;
      if (pos + len > start && pos < end) nodes.push({ n, from: Math.max(0, start - pos), to: Math.min(len, end - pos) });
      pos += len;
      if (pos >= end) break;
    }
    const all = ids && ids.length > 1 ? ids : [id];
    const title = state.index ? all.map((x) => state.index.articles[x][0]).join(' · ') : '';
    for (const { n, from, to } of nodes) {
      let node = n;
      if (from > 0) node = node.splitText(from);
      if (to - from < node.nodeValue.length) node.splitText(to - from);
      const a = document.createElement('span');
      a.className = 'mlink';
      a.dataset.id = id;
      if (all.length > 1) { a.dataset.ids = all.join(','); a.classList.add('multi'); }
      a.setAttribute('role', 'link');
      a.tabIndex = 0;
      a.title = 'המכלול: ' + title;
      node.parentNode.insertBefore(a, node);
      a.appendChild(node);
    }
  }

  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const i = Number(e.target.dataset.i);
      annotate(i);
      observer.unobserve(e.target);
    }
  }, { root: el.textArea, rootMargin: '800px 0px' });

  // ------------------------------------------------------------------ גלילה ומיקום

  function topLineIndex() {
    const book = state.book;
    if (!book || !book.els.length) return 0;
    const top = el.textArea.scrollTop + 8;
    let lo = 0;
    let hi = book.els.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (book.els[mid].offsetTop - el.book.offsetTop <= top) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function scrollToLine(index, flash) {
    const book = state.book;
    if (!book) return;
    if (index >= book.els.length) { book.target = index; return; }
    const div = book.els[Math.max(0, index)];
    el.textArea.scrollTop = div.offsetTop - el.book.offsetTop;
    if (flash && index > 0) {
      div.classList.remove('target');
      void div.offsetWidth;
      div.classList.add('target');
    }
  }

  let scrollRaf = 0;
  let reportTimer = null;
  function onScroll() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      updateSubtitle();
      clearTimeout(reportTimer);
      reportTimer = setTimeout(reportLocation, 450);
    });
  }

  function currentRef() {
    const book = state.book;
    if (!book) return '';
    const i = topLineIndex();
    return (book.title + ' ' + (book.section[i] || '')).trim();
  }

  function reportLocation() {
    const book = state.book;
    if (!book) return;
    const i = topLineIndex();
    if (i === book.lastReported) return;
    book.lastReported = i;
    if (state.reader && sameBook(book.identity, state.reader)) {
      call('reader.reportTextReaderLocation', { index: i, ref: currentRef().slice(0, 500) }).catch(() => {});
    } else if (!state.reader) {
      call('plugin.setRestoreState', { state: { schemaVersion: 1, masechet: book.title, index: i } }).catch(() => {});
    }
    if (paneMode() === 'page') renderPageList(false);
  }

  function setTitle(title, subtitle) {
    el.title.textContent = title || 'בבלי-מכלול';
    if (subtitle !== undefined) el.subtitle.textContent = subtitle;
  }

  function updateSubtitle() {
    const book = state.book;
    if (!book) return;
    const i = topLineIndex();
    let sub = book.section[i] || '';
    if (!book.done) sub += (sub ? ' · ' : '') + 'טוען…';
    else if (book.linked && state.dataError) sub += (sub ? ' · ' : '') + 'בלי קישורים (נתוני המכלול חסרים)';
    else if (!book.linked) sub += (sub ? ' · ' : '') + 'טקסט בלבד';
    el.subtitle.textContent = sub;
  }

  function showStatus(message, isError) {
    const box = document.createElement('div');
    box.className = 'status-box';
    if (!isError) {
      const sp = document.createElement('div');
      sp.className = 'spinner spinner-inline';
      box.appendChild(sp);
    }
    const t = document.createElement('div');
    t.textContent = message;
    box.appendChild(t);
    el.book.replaceChildren(box);
  }

  // ------------------------------------------------------------------ חלונית

  function openPane(focusSearch) {
    el.pane.hidden = false;
    el.splitter.hidden = false;
    el.btnPane.setAttribute('aria-pressed', 'true');
    if (!state.settings.paneOpen) { state.settings.paneOpen = true; saveSettings(); }
    if (state.hIndex < 0) renderWelcome();
    if (focusSearch) setTimeout(() => el.paneSearch.focus(), 0);
  }

  function closePane() {
    el.pane.hidden = true;
    el.splitter.hidden = true;
    el.btnPane.setAttribute('aria-pressed', 'false');
    if (state.settings.paneOpen) { state.settings.paneOpen = false; saveSettings(); }
    setActiveLink(null);
  }

  function paneMode() {
    if (el.pane.hidden) return null;
    const h = state.history[state.hIndex];
    return h ? h.kind : 'welcome';
  }

  function navigatePane(entry, push) {
    if (push !== false) {
      const cur = state.history[state.hIndex];
      if (!cur || JSON.stringify(cur) !== JSON.stringify(entry)) {
        state.history = state.history.slice(0, state.hIndex + 1);
        state.history.push(entry);
        if (state.history.length > 100) state.history.shift();
        state.hIndex = state.history.length - 1;
      }
    }
    el.paneBack.disabled = state.hIndex <= 0;
    el.paneForward.disabled = state.hIndex >= state.history.length - 1;
    openPane(false);
    if (entry.kind === 'article') renderArticles([entry.id], state.history[state.hIndex]);
    else if (entry.kind === 'multi') renderArticles(entry.ids, state.history[state.hIndex]);
    else if (entry.kind === 'search') renderSearch(entry.q);
    else if (entry.kind === 'page') renderPageList(true);
  }

  function historyStep(d) {
    const i = state.hIndex + d;
    if (i < 0 || i >= state.history.length) return;
    state.hIndex = i;
    navigatePane(state.history[i], false);
  }

  function dataProblemNote() {
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = state.dataError === 'missing'
      ? 'חבילת נתוני המכלול אינה כלולה בהתקנה הזו. יש להתקין את קובץ ה-otzplugin מדף השחרורים (Releases) של התוסף, שבו הנתונים מובנים.'
      : 'לא ניתן היה לטעון את נתוני המכלול.';
    return p;
  }

  function renderWelcome() {
    const body = el.paneBody;
    body.replaceChildren();
    if (state.dataError) { body.appendChild(dataProblemNote()); return; }
    if (state.book && state.book.linked) { renderPageList(false); return; }
    const p = document.createElement('p');
    p.className = 'empty-note';
    p.textContent = 'לחיצה על מילה מסומנת בגמרא פותחת כאן את הערך מהמכלול. אפשר גם לחפש ערך בשדה החיפוש.';
    body.appendChild(p);
  }

  /** כמה ערכים מתאימים לאותה מילה — כולם נפתחים, זה מתחת לזה (כלל א׳). */
  async function renderArticles(ids, entry) {
    const body = el.paneBody;
    body.replaceChildren();
    if (!state.index) { body.appendChild(dataProblemNote()); return; }
    const loading = document.createElement('div');
    loading.className = 'spinner';
    body.appendChild(loading);
    let arts;
    try {
      arts = await Promise.all(ids.map((id) => window.MichlolData.loadArticle(state.index, id)));
    } catch (e) {
      body.replaceChildren(dataProblemNote());
      return;
    }
    if (state.history[state.hIndex] !== entry) return;
    const parts = [];
    if (arts.length > 1) {
      const note = document.createElement('p');
      note.className = 'article-meta multi-note';
      note.textContent = 'למילה הזו מתאימים ' + arts.length + ' ערכים: ' + arts.map((a) => a.title).join(' · ');
      parts.push(note);
    }
    arts.forEach((art, k) => {
      if (k > 0) { const hr = document.createElement('hr'); hr.className = 'article-sep'; parts.push(hr); }
      parts.push(...articleNodes(art));
    });
    body.replaceChildren(...parts);
    body.scrollTop = 0;
  }

  function articleNodes(art) {
    const h = document.createElement('h2');
    h.className = 'article-title';
    h.textContent = art.title;
    const meta = document.createElement('p');
    meta.className = 'article-meta';
    meta.textContent = 'ערך מהמכלול';
    const content = document.createElement('div');
    content.className = 'article';
    content.innerHTML = art.html;
    const parts = [h, meta, content];
    if (art.truncated) {
      const n = document.createElement('p');
      n.className = 'truncated-note';
      n.textContent = 'הערך קוצר בחבילה האופליין; הערך המלא נמצא באתר המכלול.';
      parts.push(n);
    }
    const attr = document.createElement('div');
    attr.className = 'attribution';
    attr.textContent =
      `מקור: ${state.index.source || 'המכלול'}, הערך „${art.title}“. ` +
      `התוכן מופץ ברישיון ${state.index.license || 'CC BY-SA'}; ייתכנו שינויים מהגרסה המקורית (ניקוי עיצוב וקיצור). ` +
      `נשמר בחבילה: ${state.index.built || ''}.`;
    parts.push(attr);
    return parts;
  }

  function listRow(label, meta, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'list-row';
    const main = document.createElement('span');
    main.className = 'list-row-main';
    const t = document.createElement('span');
    t.className = 'list-row-title';
    t.textContent = label;
    main.appendChild(t);
    if (meta) {
      const m = document.createElement('span');
      m.className = 'list-row-meta';
      m.textContent = ' · ' + meta;
      main.appendChild(m);
    }
    b.appendChild(main);
    b.addEventListener('click', onClick);
    return b;
  }

  function renderSearch(q) {
    const body = el.paneBody;
    body.replaceChildren();
    if (!state.index) { body.appendChild(dataProblemNote()); return; }
    if (el.paneSearch.value !== q) el.paneSearch.value = q;
    const results = searchArticles(q, 80);
    const h = document.createElement('h3');
    h.className = 'list-title';
    h.textContent = results.length ? `תוצאות עבור „${q}“` : `לא נמצאו ערכים עבור „${q}“`;
    body.appendChild(h);
    if (!results.length) return;
    const list = document.createElement('div');
    list.className = 'list';
    for (const r of results) {
      list.appendChild(listRow(r.label, r.alias ? 'גם: ' + r.alias : '', () => navigatePane({ kind: 'article', id: r.id })));
    }
    body.appendChild(list);
  }

  function renderPageList(force) {
    const book = state.book;
    const body = el.paneBody;
    if (!book || !state.index) { if (force) renderWelcome(); return; }
    const top = topLineIndex();
    const section = book.section[top];
    const counts = new Map();
    for (let i = 0; i < book.source.length; i++) {
      if (book.section[i] !== section) continue;
      for (const m of book.matches[i] || []) counts.set(m.id, (counts.get(m.id) || 0) + 1);
    }
    if (!force && body.dataset.section === section && paneMode() !== 'welcome') return;
    body.dataset.section = section;
    body.replaceChildren();
    const h = document.createElement('h3');
    h.className = 'list-title';
    h.textContent = `ערכים ב${section ? 'עמוד ' + section : 'קטע הזה'}`;
    body.appendChild(h);
    if (!counts.size) {
      const p = document.createElement('p');
      p.className = 'empty-note';
      p.textContent = book.done ? 'אין קישורים בעמוד הזה.' : 'טוען…';
      body.appendChild(p);
      return;
    }
    const list = document.createElement('div');
    list.className = 'list';
    for (const [id] of counts) {
      list.appendChild(listRow(state.index.articles[id][0], '', () => navigatePane({ kind: 'article', id })));
    }
    body.appendChild(list);
  }

  function setActiveLink(node) {
    if (state.activeLink) state.activeLink.classList.remove('active');
    state.activeLink = node;
    if (node) node.classList.add('active');
  }

  // ------------------------------------------------------------------ מפריד

  function initSplitter() {
    let dragging = false;
    el.splitter.addEventListener('pointerdown', (e) => {
      dragging = true;
      el.splitter.setPointerCapture(e.pointerId);
      el.splitter.classList.add('dragging');
    });
    el.splitter.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = el.workspace.getBoundingClientRect();
      // RTL: החלונית משמאל — רוחבה הוא המרחק מהקצה השמאלי.
      const pct = Math.round(((e.clientX - rect.left) / rect.width) * 100);
      state.settings.paneWidth = Math.max(20, Math.min(70, pct));
      document.documentElement.style.setProperty('--pane-width', state.settings.paneWidth + '%');
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      el.splitter.classList.remove('dragging');
      saveSettings();
    };
    el.splitter.addEventListener('pointerup', end);
    el.splitter.addEventListener('pointercancel', end);
  }

  // ------------------------------------------------------------------ קורא ברירת מחדל

  async function refreshDefaultReader() {
    try {
      state.defaultReader = await call('reader.getDefaultTextReader', {});
    } catch (_) {
      state.defaultReader = null;
    }
    const d = state.defaultReader;
    el.btnDefault.hidden = !d;
    el.btnDefault.textContent = d && d.enabled
      ? 'ביטול: הצגת ספרים באוצריא דרך בבלי-מכלול'
      : 'הפעלה: הצגת מסכתות הבבלי באוצריא עם קישורים';
    renderHomeReaderStatus();
  }

  async function toggleDefaultReader() {
    const enable = !(state.defaultReader && state.defaultReader.enabled);
    try {
      await call('reader.setDefaultTextReader', { enabled: enable });
      toast(enable
        ? 'מעכשיו מסכתות הבבלי ייפתחו באוצריא עם קישורים למכלול.'
        : 'הקורא הרגיל של אוצריא הוחזר.', 'success');
    } catch (e) {
      toast('לא ניתן לשנות את קורא ברירת המחדל: ' + (e.message || e.code), 'error');
    }
    refreshDefaultReader();
  }

  // ------------------------------------------------------------------ מצב לשונית כלי

  function renderHome() {
    const h = el.home;
    h.hidden = false;
    el.book.replaceChildren();
    h.replaceChildren();
    const title = document.createElement('h2');
    title.textContent = 'הבבלי עם המכלול';
    const p = document.createElement('p');
    p.textContent =
      'מושגים, אישים ומקומות בגמרא הופכים לקישורים; לחיצה פותחת את הערך מהמכלול בחלונית בצד שמאל. ' +
      'הטקסט הוא הבבלי שבאוצריא עצמה, והערכים שמורים בתוסף — הכל עובד בלי אינטרנט.';
    const status = document.createElement('p');
    status.id = 'home-reader-status';
    const actions = document.createElement('div');
    actions.className = 'actions';
    const bDefault = document.createElement('button');
    bDefault.type = 'button';
    bDefault.className = 'btn btn-primary';
    bDefault.id = 'home-default';
    bDefault.addEventListener('click', toggleDefaultReader);
    const bSearch = document.createElement('button');
    bSearch.type = 'button';
    bSearch.className = 'btn';
    bSearch.textContent = 'חיפוש ערך במכלול';
    bSearch.addEventListener('click', () => openPane(true));
    actions.append(bDefault, bSearch);
    const sub = document.createElement('h3');
    sub.className = 'list-title';
    sub.textContent = 'או בחירת מסכת לעיון כאן:';
    const grid = document.createElement('div');
    grid.className = 'masechet-grid';
    for (const m of MASECHTOT) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn';
      b.textContent = m;
      b.addEventListener('click', () => openMasechet(m, 0));
      grid.appendChild(b);
    }
    h.append(title, p, status, actions, sub, grid);
    if (state.dataError) h.insertBefore(dataProblemNote(), status);
    renderHomeReaderStatus();
  }

  function renderHomeReaderStatus() {
    const status = document.getElementById('home-reader-status');
    const btn = document.getElementById('home-default');
    if (!status || !btn) return;
    const d = state.defaultReader;
    if (!d) {
      status.textContent = 'גרסת אוצריא הזו אינה תומכת בקורא תוספים; אפשר לעיין במסכתות כאן.';
      btn.hidden = true;
      return;
    }
    btn.hidden = false;
    if (d.enabled) {
      status.textContent = 'פעיל: מסכתות בבלי שנפתחות באוצריא מוצגות עם קישורים. ספרים אחרים עוברים לקורא הרגיל.';
      btn.textContent = 'ביטול והחזרת הקורא הרגיל';
    } else {
      status.textContent = 'כדי לראות את הקישורים בכל פעם שפותחים מסכת בבלי באוצריא, הפעילו את בבלי-מכלול כקורא הטקסט.';
      btn.textContent = 'הפעלה כקורא הטקסט של אוצריא';
    }
  }

  async function findMasechet(name) {
    const res = await call('library.findBooks', { query: name, limit: 30 });
    const cands = (res || []).filter((b) => (b.title || b.bookId) === name && (!b.type || b.type === 'text'));
    for (const b of cands) {
      let path = b.categoryPath || '';
      if (!path) {
        try {
          const meta = await call('library.getBookMetadata', identityOf(b));
          path = (meta && meta.categoryPath) || '';
        } catch (_) { /* בלי נתיב */ }
      }
      if (isBavliPath(path) !== false) return b;
    }
    return null;
  }

  function isBavliPath(path) {
    if (!path) return null;
    if (/ירושלמי|מפרשים|ראשונים|אחרונים/.test(path)) return false;
    return /בבלי|ש"ס|ש״ס|תלמוד/.test(path);
  }

  async function openMasechet(name, index) {
    el.masechet.value = name;
    showStatus(`מחפש את מסכת ${name} בספריית אוצריא…`);
    el.home.hidden = true;
    let b;
    try {
      b = await findMasechet(name);
    } catch (e) {
      showStatus(`שגיאה בחיפוש הספר: ${e.message || e}`, true);
      return;
    }
    if (!b) {
      showStatus(`מסכת ${name} לא נמצאה בספריית אוצריא.`, true);
      return;
    }
    await loadBook(identityOf(b), { title: name, linked: true, display: false, target: index || 0 });
  }

  async function startTool(restore) {
    el.masechet.hidden = false;
    el.btnNative.hidden = false;
    el.btnNative.textContent = 'פתיחת המסכת בקורא של אוצריא';
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = 'בחירת מסכת…';
    el.masechet.appendChild(opt0);
    for (const m of MASECHTOT) {
      const o = document.createElement('option');
      o.value = m;
      o.textContent = m;
      el.masechet.appendChild(o);
    }
    el.masechet.addEventListener('change', () => {
      if (el.masechet.value) openMasechet(el.masechet.value, 0);
      else { state.book = null; renderHome(); setTitle('בבלי-מכלול', ''); }
    });
    setTitle('בבלי-מכלול', '');
    await refreshDefaultReader();
    const saved = restore && restore.state;
    if (saved && saved.schemaVersion === 1 && MASECHTOT.includes(saved.masechet)) {
      openMasechet(saved.masechet, saved.index || 0);
    } else {
      renderHome();
    }
  }

  // ------------------------------------------------------------------ מצב קורא משובץ

  async function isBavliBook(r) {
    const title = String(r.title || r.bookId || '').trim();
    if (!MASECHTOT.includes(title)) return false;
    try {
      const meta = await call('library.getBookMetadata', identityOf(r));
      const v = isBavliPath((meta && meta.categoryPath) || '');
      if (v !== null) return v;
    } catch (_) { /* לפי השם */ }
    return true;
  }

  async function startEmbedded(r) {
    el.btnNative.hidden = false;
    el.btnNative.textContent = 'פתיחת הספר בקורא הרגיל';
    if (r.display && r.display.fontSize) setFontSize(r.display.fontSize);
    setTitle(r.title || r.bookId, '');
    showStatus('טוען…');
    refreshDefaultReader();
    const bavli = await isBavliBook(r);
    if (!bavli && state.settings.autoNative) {
      showStatus('זה אינו מסכת בבלי — עובר לקורא הרגיל של אוצריא…');
      try {
        const ok = await call('reader.openBook', Object.assign(identityOf(r), { index: r.currentIndex || 0, reader: 'native' }));
        if (ok !== false) return;
      } catch (_) { /* נציג כטקסט רגיל */ }
    }
    await loadBook(identityOf(r), {
      title: r.title || r.bookId,
      linked: bavli,
      display: true,
      target: r.currentIndex || 0,
    });
  }

  function setFontSize(px) {
    if (typeof px === 'number' && px > 0) document.documentElement.style.setProperty('--font-size-reading', px + 'px');
  }

  async function openNative() {
    const book = state.book;
    if (!book) return;
    try {
      const payload = Object.assign({}, book.identity, { index: topLineIndex() });
      if (state.reader) payload.reader = 'native';
      await call('reader.openBook', payload);
    } catch (e) {
      toast('לא ניתן לפתוח בקורא הרגיל: ' + (e.message || e), 'error');
    }
  }

  // ------------------------------------------------------------------ אירועים

  function closeMenu() {
    el.menu.hidden = true;
    el.btnSettings.setAttribute('aria-expanded', 'false');
  }

  function bindUi() {
    el.textArea.addEventListener('scroll', onScroll, { passive: true });
    el.book.addEventListener('click', (e) => {
      const a = e.target.closest('.mlink');
      if (!a || !state.settings.links) return;
      if (window.getSelection && String(window.getSelection()).length > 0) return; // גרירה לבחירת טקסט
      setActiveLink(a);
      if (a.dataset.ids) navigatePane({ kind: 'multi', ids: a.dataset.ids.split(',').map(Number) });
      else navigatePane({ kind: 'article', id: Number(a.dataset.id) });
    });
    el.book.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const a = e.target.closest && e.target.closest('.mlink');
      if (!a) return;
      e.preventDefault();
      a.click();
    });
    el.paneBody.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-a]');
      if (!a) return;
      e.preventDefault();
      navigatePane({ kind: 'article', id: Number(a.dataset.a) });
    });
    el.btnLinks.addEventListener('click', () => {
      state.settings.links = !state.settings.links;
      applySettingsUi();
      saveSettings();
    });
    el.btnSearch.addEventListener('click', () => openPane(true));
    el.btnPane.addEventListener('click', () => (el.pane.hidden ? openPane(false) : closePane()));
    el.paneClose.addEventListener('click', closePane);
    el.paneBack.addEventListener('click', () => historyStep(-1));
    el.paneForward.addEventListener('click', () => historyStep(1));
    el.panePage.addEventListener('click', () => navigatePane({ kind: 'page' }));
    let searchTimer = null;
    el.paneSearch.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = el.paneSearch.value.trim();
      searchTimer = setTimeout(() => {
        if (!q) return;
        const cur = state.history[state.hIndex];
        // הקלדה מעדכנת את רשומת החיפוש הנוכחית במקום לנפח את ההיסטוריה.
        if (cur && cur.kind === 'search') { cur.q = q; navigatePane(cur, false); }
        else navigatePane({ kind: 'search', q });
      }, 200);
    });
    el.paneSearch.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const r = searchArticles(el.paneSearch.value, 1);
      if (r.length) navigatePane({ kind: 'article', id: r[0].id });
    });
    el.btnSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = el.menu.hidden;
      el.menu.hidden = !open;
      el.btnSettings.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', (e) => {
      if (!el.menu.hidden && !el.menu.contains(e.target)) closeMenu();
    });
    el.optLinks.addEventListener('change', () => {
      state.settings.links = el.optLinks.checked;
      applySettingsUi();
      saveSettings();
    });
    el.optFirst.addEventListener('change', () => {
      state.settings.firstOnly = el.optFirst.checked;
      saveSettings();
      relinkAll();
    });
    el.optNative.addEventListener('change', () => {
      state.settings.autoNative = el.optNative.checked;
      saveSettings();
    });
    el.btnDefault.addEventListener('click', () => { closeMenu(); toggleDefaultReader(); });
    el.btnNative.addEventListener('click', () => { closeMenu(); openNative(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el.menu.hidden) closeMenu();
        else if (!el.pane.hidden) closePane();
      } else if (e.altKey && e.key === 'ArrowRight') historyStep(-1);
      else if (e.altKey && e.key === 'ArrowLeft') historyStep(1);
    });
    initSplitter();
  }

  function bindHost() {
    const O = window.Otzaria;
    O.on('theme.changed', (theme) => window.applyTheme(theme));
    O.on('reader.textReaderNavigate', (r) => {
      if (!state.reader || !sameBook(r, state.reader)) return;
      if (state.book && Number.isInteger(r.currentIndex)) scrollToLine(r.currentIndex, true);
    });
    O.on('reader.textReaderCommand', (c) => {
      if (!state.reader || !sameBook(c, state.reader)) return;
      if (c.action === 'settings') {
        el.menu.hidden = false;
        el.btnSettings.setAttribute('aria-expanded', 'true');
      } else if (c.action === 'advance') {
        el.textArea.scrollBy({ top: (c.direction || 1) * el.textArea.clientHeight * 0.9 });
      } else if (c.action === 'display') {
        if (c.display && c.display.fontSize) setFontSize(c.display.fontSize);
        const book = state.book;
        if (book) {
          // פרופיל התצוגה (ניקוד, שמות הקודש...) השתנה: טוענים מחדש באותו מיקום.
          loadBook(book.identity, { title: book.title, linked: book.linked, display: true, target: topLineIndex() });
        }
      }
    });
    O.on('plugin.boot', async (payload) => {
      window.applyTheme(payload.theme);
      state.reader = payload.reader && payload.reader.embedded ? payload.reader : null;
      await loadSettings();
      applySettingsUi();
      const dataReady = loadData();
      if (state.settings.paneOpen && !state.reader) openPane(false);
      dataReady.then(() => {
        // המילון הגיע אחרי שחלק מהטקסט כבר הוצג — מחשבים קישורים לכל מה שנטען.
        if (state.book && state.book.linked && state.book.source.length) relinkAll();
        if (!el.pane.hidden && state.hIndex < 0) renderWelcome();
        if (!el.home.hidden) renderHome();
        updateSubtitle();
      });
      if (state.reader) {
        await dataReady;
        startEmbedded(state.reader);
        if (state.settings.paneOpen) openPane(false);
      } else {
        startTool(payload.restore);
      }
    });
  }

  bindUi();
  applySettingsUi();
  if (state.hasHost) {
    bindHost();
  } else {
    setTitle('בבלי-מכלול', 'יש לפתוח את התוסף מתוך אוצריא');
    loadData().then(() => { renderHome(); });
  }
})();
