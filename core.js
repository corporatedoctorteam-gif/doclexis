/* DocLexis scoring engine: plain rules, no AI. Holds no answer keys. Works in the browser and in Node (for tests).
   To add AI feedback later: call your AI service after LX.score() and pass its text into the feedback box. */
(function (root) {
'use strict';
const LX = {};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
LX.CRIT = [['acc', 'Accuracy'], ['str', 'Structure and format'], ['aud', 'Audience and clarity'], ['ref', 'Referencing'], ['com', 'Compliance'], ['lan', 'Language and style']];

/* ---------- small Markdown to HTML converter (sources and model answers) ---------- */
LX.md = s => {
  const il = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  const out = [], L = String(s || '').split('\n'); let i = 0, par = [];
  const flush = () => { if (par.length) out.push(`<p>${par.map(il).join('<br>')}</p>`); par = []; };
  const list = (re, tag) => { const it = []; while (i < L.length && re.test(L[i])) it.push(il(L[i++].replace(re, ''))); out.push(`<${tag}>${it.map(x => `<li>${x}</li>`).join('')}</${tag}>`); };
  while (i < L.length) {
    const l = L[i], h = l.match(/^(#{1,3}) (.*)/);
    if (h) { flush(); out.push(`<h${h[1].length}>${il(h[2])}</h${h[1].length}>`); i++; }
    else if (/^- /.test(l)) { flush(); list(/^- /, 'ul'); }
    else if (/^\d+\. /.test(l)) { flush(); list(/^\d+\. /, 'ol'); }
    else if (/^\|/.test(l)) { flush(); const r = []; while (i < L.length && /^\|/.test(L[i])) { if (!/^\|[-| ]+\|$/.test(L[i])) r.push(L[i].slice(1, -1).split('|').map(c => il(c.trim()))); i++; } out.push(`<table><tbody>${r.map((c, n) => `<tr>${c.map(x => n ? `<td>${x}</td>` : `<th>${x}</th>`).join('')}</tr>`).join('')}</tbody></table>`); }
    else if (!l.trim()) { flush(); i++; } else { par.push(l); i++; }
  }
  flush(); return out.join('\n');
};

/* ---------- HTML (already cleaned) to text blocks ---------- */
const ent = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
LX.blocks = html => {
  const o = []; let h = String(html || '').replace(/\r?\n/g, ' ').replace(/<sup>\s*\[?([\d,\s-]+)\]?\s*<\/sup>/gi, ' [$1]');
  h = h.replace(/<tr[^>]*>(.*?)<\/tr>/gi, (m, r) => `<x-row>${r.replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' ')}</x-row>`);
  const re = /<(h[1-3]|p|li|x-row|div)[^>]*>(.*?)<\/\1>/gi; let m, last = 0;
  const add = (t, s) => { s.split(/<br\s*\/?>/i).forEach(x => { x = ent(x.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); if (x) o.push({ t, s: x }); }); };
  while ((m = re.exec(h))) { const gap = h.slice(last, m.index).replace(/<\/?(ul|ol|table|tbody|thead)[^>]*>/gi, ''); if (gap.trim()) add('p', gap); add(m[1].toLowerCase() === 'x-row' ? 'row' : m[1].toLowerCase() === 'div' ? 'p' : m[1].toLowerCase(), m[2]); last = re.lastIndex; }
  const tail = h.slice(last).replace(/<\/?(ul|ol|table|tbody|thead)[^>]*>/gi, ''); if (tail.trim()) add('p', tail);
  return o;
};
const isH = b => /^h/.test(b.t);
const REFH = /^(references?|reference list|sources)\s*:?$/i;
const body = bl => { const i = bl.findIndex(b => isH(b) && REFH.test(b.s)); return i < 0 ? bl : bl.slice(0, i).concat((j => j < 0 ? [] : bl.slice(i + 1 + j))(bl.slice(i + 1).findIndex(isH))); };
const W = s => (s.replace(/\|/g, ' ').match(/[A-Za-z0-9µ#@][^\s]*/g) || []);
LX.words = html => body(LX.blocks(html)).reduce((n, b) => n + W(b.s).length, 0);

/* ---------- readability: Flesch Reading Ease and Flesch-Kincaid grade ---------- */
const SY = { any: 2, area: 3, ideas: 3, idea: 3, being: 2, something: 2, evening: 2, chocolate: 2, nausea: 3, diabetes: 4, dengue: 2, colleague: 2, create: 2, react: 2, eyes: 1, eye: 1, fluid: 2, fluids: 2, tired: 2, going: 2, doing: 2, people: 2, create: 2, every: 2, different: 3, business: 2, medicine: 3, diarrhoea: 4 };
LX.syl = w => {
  w = w.toLowerCase().replace(/[^a-z]/g, ''); if (!w) return 1; if (SY[w]) return SY[w]; if (w.length <= 3) return 1;
  w = w.replace(/(are|e)ful/, 'ful').replace(/([^aeiouy])e(ment|ly|less|ness|ty)(s?)$/, '$1$2$3').replace(/^base|^some/, m => m.slice(0, -1));
  w = /(?:[sxz]|ch|sh|c|g)es$/.test(w) ? w : w.replace(/(?:[^aeiouy]|[aeiouy]l|[^l]l{2})es$/, m => m[0]).replace(/([^aeiouy]l|[^aeiouytd])ed$/, (m, a) => /^[^aeiouyl]l$/.test(a) ? a + 'e' : a); w = /[^aeiouyl]le$/.test(w) ? w : w.replace(/([^aeiouy])e$/, '$1');
  w = w.replace(/^y/, '').replace(/(qu|gu(?=[aeiou]))/g, 'q').replace(/[tsc]i(?=on|a[ln]|ou|en)/g, 's').replace(/gi(?=on|ous)/g, 'j').replace(/i(?=[aou])|i(?=e[rt][a-z]*$)|u(?=a[ltr])|o(?=es)|e(?=o[^u]|u[ms])/g, '$&-');
  return Math.max(1, (w.match(/[aeiouy]{1,2}/g) || []).length); };
const sents = s => s.replace(/\[[\d,\s;p.-]+\]/g, '').replace(/\b(Dr|Mr|Mrs|Ms|Prof|vs|e\.g|i\.e|No|approx|et al)\./g, '$1').replace(/(\d)\.(\d)/g, '$1·$2').split(/(?<=[.!?])["')]*\s+(?=[A-Z0-9"'(])/).map(x => x.trim()).filter(x => /[A-Za-z]{2}/.test(x));
LX.sentences = html => body(LX.blocks(html)).filter(b => b.t === 'p' || (b.t === 'li' && (/[.!?]$/.test(b.s) || W(b.s).length > 5))).flatMap(b => sents(b.s)).filter(s => !/^#/.test(s));
LX.read = (html, list) => {
  const S = list || LX.sentences(html), n = S.length; if (!n) return { n: 0, words: 0, ease: null, grade: null, avg: 0, long: [] };
  let w = 0, y = 0; const long = []; S.forEach(s => { const a = W(s.replace(/#\w+/g, '').replace(/\S+@\S+/g, '')).filter(x => /[A-Za-z0-9]/.test(x)); w += a.length; a.forEach(x => x.split(/[-/]/).filter(Boolean).forEach(p => y += /[a-z]/i.test(p) ? LX.syl(p) : 1)); if (a.length > 28) long.push(s); });
  if (!w) return { n: 0, words: 0, ease: null, grade: null, avg: 0, long };
  return { n, words: w, avg: Math.round(w / n * 10) / 10, ease: Math.round(206.835 - 1.015 * w / n - 84.6 * y / w), grade: Math.max(0, Math.round((0.39 * w / n + 11.8 * y / w - 15.59) * 10) / 10), long };
};

/* ---------- tolerant text matching ---------- */
const NW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, eighteen: 18, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
const norm = LX.norm = s => String(s ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, '-').replace(/ /g, ' ')
  .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d)\s*(per cent\b|percent\b|%)/g, '$1%').replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not').replace(/\b[a-z]+\b/g, m => Object.prototype.hasOwnProperty.call(NW, m) ? NW[m] : m)
  .replace(/(\d)\s*-\s*(?=\d)/g, '$1 to ').replace(/(\d)\s*(mcg|µg|μg)\b/g, '$1 microgram').replace(/(\d)(mg|ml|g|kg|mmhg|microgram)/g, '$1 $2').replace(/\s+/g, ' ').trim();
const rx = {}; const mk = (a, end) => rx[a + '|' + !!end] ||= (() => { const n = norm(a), e = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return new RegExp((/^\d/.test(n) ? '(?<![\\d.])' : /^[a-z]/.test(n) ? '(?<![a-z0-9])' : '') + e + (/\d$/.test(n) ? '(?!\\d|\\.\\d|%)' : end && /[a-z]$/.test(n) ? '(?![a-z])' : ''), 'g'); })();
const has = (t, a, end) => { const r = mk(a, end); r.lastIndex = 0; return r.test(t); };
// alternatives are split by |, and + means that all parts are in the same paragraph, bullet, table row or section
const found = LX.found = (alts, bl, secs) => alts.split('|').some(a => { const p = a.split('+').map(x => x.trim()); return bl.some(b => p.every(x => has(b, x))) || (p.length > 1 && (secs || []).some(b => p.every(x => has(b, x)))); });
const NEG = /\b(no|not|never|cannot|can't|don't|doesn't|isn't|without|nor|rather than|instead of|avoid)\b[^.;:]{0,40}$/;
const bad = LX.bad = (t, p) => { const r = mk(p, true); r.lastIndex = 0; let m; while ((m = r.exec(t))) if (!NEG.test(t.slice(Math.max(0, m.index - 60), m.index))) return true; return false; };
LX.BASEX = ['cure', 'cures', 'cured', 'proves', 'proven', '100% safe', '100% effective', 'completely safe', 'totally safe', 'perfectly safe', 'miracle', 'guarantee', 'guaranteed', 'guarantees', 'no side effects', 'risk-free', 'breakthrough', 'wonder drug', 'works for everyone'];
const pl = s => s.split('=>');
const nums = s => norm(s).replace(/\[[^\]]*\]/g, ' ').match(/\d+(?:\.\d+)?/g) || [];

/* ---------- reference checks ---------- */
LX.refProblems = (r, loose) => {
  const p = [], s = String(r || '').trim(); if (!s) return ['The reference is empty'];
  if (!/(\.|doi:\s?10\.\S+)$/i.test(s)) p.push('End the reference with a full stop');
  if (!/\b(19|20)\d\d\b/.test(s)) p.push('Add the year');
  if (!(loose && /;\s*(19|20)\d\d\.?$/.test(s))) { if (!/(19|20)\d\d;\s?\d+(\(\d+[^)]*\))?:\s?[eS]?\d+/.test(s)) p.push('Write the year, volume, issue and pages like this: 2024;12(3):145-152'); }
  if (/\b[A-Z]\.\s?[A-Z]?\.?,/.test(s) || /^[A-Z][a-z]+,\s[A-Z]\./.test(s)) p.push('Write initials without full stops: Rao SM, not Rao, S.M.');
  if ((s.match(/\.\s/g) || []).length < 2 && !loose) p.push('Put a full stop after the authors, the title and the journal');
  return p;
};
LX.cites = html => { const t = body(LX.blocks(html)).map(b => b.s).join(' '), o = []; (t.match(/\[[^\]]{1,40}\]/g) || []).forEach(c => c.slice(1, -1).split(';').forEach(p => { const x = p.split(/,?\s*pp?\./)[0]; (x.match(/\d+\s*[-–]\s*\d+|\d+/g) || []).forEach(n => { const [a, b] = n.split(/[-–]/).map(Number); for (let i = a; i <= (b || a) && i < 60; i++) o.push(i); }); })); return o; };

/* ---------- headings and sections ---------- */
const hn = s => norm(s).replace(/[^a-z0-9 ]/g, '').trim();
LX.heads = (t, bl) => (t.h || []).map(a => { const al = a.split('|'), i = bl.findIndex(b => (isH(b) || (b.t === 'p' && b.s.length < 70)) && al.some(x => { const n = hn(x), v = hn(b.s); return v === n || (isH(b) && (v.startsWith(n + ' ') || v.includes(n))); })); return { l: al[0], i }; });
const section = (bl, i) => { const o = []; for (let j = i + 1; j < bl.length && !isH(bl[j]); j++) o.push(bl[j].s); return o; };
const rnd = Math.round, clamp = v => Math.max(0, Math.min(100, rnd(v))), pct = (a, b) => b ? a / b * 100 : 100;

/* ---------- checks that need no answer key: the student sees these live ---------- */
LX.live = (t, a) => {
  const bl = LX.blocks(a.html), b = body(bl), C = [], add = (c, l, ok, d, w = 1) => C.push({ c, l, ok, d: d || '', w }), wc = LX.words(a.html), rd = LX.read(a.html);
  if (t.w) { const [lo, hi] = t.w, off = wc < lo ? (lo - wc) / lo : wc > hi ? (wc - hi) / hi : 0; add('str', `Word count: ${lo} to ${hi}`, off === 0 ? 1 : off <= .1 ? .6 : Math.max(0, .5 - off), `${wc} words`, Math.max(2, (t.h || []).length * .6)); }
  const H = LX.heads(t, bl); H.forEach(h => add('str', `Section: ${h.l}`, h.i >= 0 ? 1 : 0, h.i >= 0 ? '' : 'Not found'));
  const sec = n => { const h = H.find(x => x.l === n); return h && h.i >= 0 ? section(bl, h.i) : []; };
  if (t.seo) {
    const mt = sec('Meta title')[0] || '', md = sec('Meta description')[0] || '', h1 = bl.find(x => x.t === 'h1'), k = norm(t.kw), hi = h1 ? bl.indexOf(h1) : -1, p1 = hi >= 0 ? section(bl, hi)[0] || '' : '';
    add('str', 'Meta title: 60 characters or fewer', mt && mt.length <= 60 ? 1 : 0, mt ? `${mt.length} characters` : 'Not found'); add('str', 'Meta description: 155 characters or fewer', md && md.length <= 155 ? 1 : 0, md ? `${md.length} characters` : 'Not found'); add('str', 'One H1 heading', h1 ? 1 : 0);
    add('str', `Search phrase "${t.kw}" in the meta title`, norm(mt).includes(k) ? 1 : 0); add('str', 'Search phrase in the H1 or first paragraph', norm((h1 ? h1.s : '') + ' ' + p1).includes(k) ? 1 : 0); add('str', 'Search phrase in one H2', bl.some(x => x.t === 'h2' && norm(x.s).includes(k) && !/^meta/i.test(x.s)) ? 1 : 0);
  }
  if (t.per) H.forEach(h => { if (h.i < 0) return; const n = section(bl, h.i).reduce((n, s) => n + (/^alt text/i.test(s) ? 0 : W(s).filter(x => x[0] !== '#').length), 0); add('str', `${h.l}: ${t.per} words or fewer`, n && n <= t.per ? 1 : n <= t.per * 1.15 && n ? .5 : 0, `${n} words`); });
  (t.lim || []).forEach(([n, m]) => { const s = sec(n)[0] || ''; add('str', `${n}: ${m} characters or fewer`, s && s.length <= m ? 1 : 0, s ? `${s.length} characters` : 'Not found'); });
  if (t.gr && t.w) add('aud', `Reading grade: ${t.gr} or lower`, rd.grade == null ? 0 : rd.grade <= t.gr + .05 ? 1 : Math.max(0, 1 - (rd.grade - t.gr) * .2), rd.grade == null ? 'No text yet' : `Grade ${rd.grade}, reading ease ${rd.ease}`, 4);
  if (t.w) { const lim = t.gr && t.gr <= 10 ? 18 : 22; add('aud', `Average sentence: ${lim} words or fewer`, !rd.n ? 0 : rd.avg <= lim ? 1 : Math.max(0, 1 - (rd.avg - lim) * .12), rd.n ? `${rd.avg} words` : 'No text yet', 2); }
  if (t.refs) {
    const R = (a.refs || []).filter(x => x.trim()), ci = LX.cites(a.html), pr = R.map(x => LX.refProblems(x, t.refLoose)), nb = pr.filter(x => x.length).length;
    add('ref', `References: at least ${t.refs}`, Math.min(1, R.length / t.refs), `${R.length} listed`, 4); add('ref', 'Vancouver/AMA format', R.length ? 1 - nb / R.length : 0, nb ? uniq(pr.flat()).join('. ') : '', 3);
    const un = R.map((_, i) => i + 1).filter(n => !ci.includes(n)), gh = uniq(ci).filter(n => n > R.length); add('ref', 'Every reference is cited in the text', R.length ? 1 - un.length / R.length : 0, un.length ? `Not cited: ${un.join(', ')}` : '', 2);
    const fo = uniq(ci); add('ref', 'Citations are numbered in order', !ci.length ? 0 : gh.length ? 0 : fo.every((n, i) => n === i + 1) ? 1 : .5, gh.length ? `No reference for: ${gh.join(', ')}` : '', 1);
  }
  return { checks: C, words: wc, read: rd, heads: H };
};
const uniq = a => [...new Set(a)];
const copied = (bl, src) => { const g = (s, n = 8) => { const w = norm(s).replace(/[^a-z0-9% ]/g, '').split(' '), o = []; for (let i = 0; i + n <= w.length; i++) o.push(w.slice(i, i + n).join(' ')); return o; }, S = new Set(g(src)), x = bl.flatMap(b => g(b)); return x.length < 20 ? 0 : x.filter(y => S.has(y)).length / x.length; };

/* ---------- full score: needs the answer key, so only the instructor can run it ---------- */
LX.weights = t => t.weights || (t.stmts ? [60, 0, 0, 0, 25, 15] : t.grid && !t.w ? (t.grid.cols.some(c => c.k === 'v') ? [60, 0, 0, 40, 0, 0] : [35, 20, 15, 0, 20, 10]) : t.refs ? [25, 15, 15, 15, 20, 10] : [30, 20, 20, 0, 20, 10]);
const cellOk = (al, v) => { const n = norm(v); if (!n) return false; return al.split('|').some(x => { const eq = x.trim()[0] === '='; if (eq) { const c = s => norm(s).replace(/^(n|pages?|pp?)[\s.=:]*/, '').replace(/[^a-z0-9.,%-]/g, ''); return c(x.trim().slice(1)) === c(v); } return x.split('+').every(p => has(n, p.trim())); }); };
LX.cellOk = cellOk;
LX.score = (t, k, a) => {
  a = a || {}; const R = { checks: [], crit: {}, score: 0, hold: [] }; let cap = 100; const hold = (why, c) => { R.hold.push(why); cap = Math.min(cap, c); }; const add = (c, l, ok, d, w = 1) => R.checks.push({ c, l, ok, d: d || '', w }), A = {};
  const sc = c => { const x = R.checks.filter(y => y.c === c); return x.length ? x.reduce((n, y) => n + y.ok * y.w, 0) / x.reduce((n, y) => n + y.w, 0) * 100 : 100; };
  const own = [], txtAll = () => norm(own.join(' . ')); let comp = 1, pen = { acc: 0, com: 0, lan: 0, aud: 0 };
  if (t.stmts) {
    const F = a.flags || {}, K = k.flags, ids = t.stmts.map(s => s[0]), T = Object.fromEntries(t.stmts.map(s => [s[0], s[2]])); let hit = 0, cat = 0, com = 0, fa = 0, nf = 0;
    ids.forEach(i => { const f = F[i], q = K[i]; if (f) { nf++; if (W(f.note || '').length >= 4) com++; } if (q && f) { hit++; const c = q[0].includes(f.cat); if (c) cat++; add('acc', `Found: "${T[i]}"`, 1, c ? '' : `Problem type: ${f.cat || 'not chosen'}. Expected: ${q[0].join(' or ')}`); R.checks[R.checks.length - 1].o = c ? 'hit' : 'part'; } else if (q) { add('acc', `Missed: "${T[i]}"`, 0, q[1]); R.checks[R.checks.length - 1].o = 'miss'; } else if (f) { fa++; add('acc', `False alarm: "${T[i]}"`, 0, 'This statement matches the source', 0); R.checks[R.checks.length - 1].o = 'fa'; } });
    const tot = Object.keys(K).length; A.acc = pct(hit, tot) - fa * 10; A.com = hit ? pct(cat, hit) : 0; A.lan = nf ? pct(com, nf) : 0; add('com', 'Right type of problem chosen', hit ? cat / hit : 0, `${cat} of ${hit}`, 0); add('lan', 'A clear comment on every flag', nf ? com / nf : 0, `${com} of ${nf}`, 0); R.mlr = { hit, miss: tot - hit, fa };
  } else {
    let cellPart = null;
    if (t.grid) {
      const G = a.grid || {}; let ok = 0, tot = 0, rok = 0, rt = 0, lim = 0, lt = 0, fo = 0, fn = 0; 
      t.grid.rows.forEach(r => t.grid.cols.forEach(c => { const K = (k.cells[r[0]] || {})[c.k]; if (!K) return; const v = (G[r[0]] || {})[c.k] || '', g = cellOk(K[0], v), ref = c.k === 's' || (c.k === 'p' && t.grid.cols.some(x => x.k === 'v')); add(ref ? 'ref' : 'acc', `${t.grid.cols.length > 1 ? r[1] + ' ' + c.l : r[1]}`, g ? 1 : 0, g ? '' : `${v ? 'Yours: ' + v + '. ' : 'Blank. '}Key: ${K[1]}`); if (ref) { rt++; if (g) rok++; } else { tot++; if (g) ok++; } if (c.rf && !/^\s*(delete|remove|ok)\b/i.test(v)) { fn++; const p = LX.refProblems(v); if (v && !p.length) fo++; else add('ref', `${r[1]}: format`, 0, v ? p.join('. ') : 'Blank', 0); } if (c.ty === 'txt' && v) { own.push(v); if (r[2]) { lt++; if (v.length <= r[2]) lim++; else add('str', `Too long: ${r[1]}`, 0, `${v.length} of ${r[2]} characters`); } } else if (r[2]) lt++; }));
      cellPart = pct(ok, tot); if (rt) A.ref = pct(rok, rt); if (t.grid.cols.some(c => c.rf)) { A.ref = fn ? pct(fo, fn) : 100; add('ref', 'References in the right format', fn ? fo / fn : 1, `${fo} of ${fn}`, 0); } if (lt) { A.str = pct(lim, lt); add('str', 'Character limits', lim / lt, `${lim} of ${lt} inside the limit`, 0); }
      const filled = t.grid.rows.reduce((n, r) => n + t.grid.cols.filter(c => ((G[r[0]] || {})[c.k] || '').trim()).length, 0) / (t.grid.rows.length * t.grid.cols.length); comp = Math.min(1, filled / .8);
      if (!t.w && t.gr) { const rd = LX.read('', own.flatMap(sents)); add('aud', `Reading grade: ${t.gr} or lower`, rd.grade == null ? 0 : rd.grade <= t.gr ? 1 : Math.max(0, 1 - (rd.grade - t.gr) * .2), rd.grade == null ? 'No text' : `Grade ${rd.grade}`, 3); }
    }
    if (t.w) { const L = LX.live(t, a); R.checks.push(...L.checks); R.words = L.words; R.read = L.read; comp = Math.min(comp, L.words / (t.w[0] * .6)); own.push(...body(LX.blocks(a.html)).map(b => b.s)); }
    const full = LX.blocks(a.html), BN = own.map(norm), secs = full.map((b, i) => isH(b) ? norm([b.s, ...section(full, i)].join(' ')) : '').filter(Boolean), tx = txtAll(); if (!secs.length) secs.push(tx);
    const fx = (k.f || []).map(pl).map(([l, al]) => { const g = found(al, BN, secs); add('acc', l, g ? 1 : 0, g ? '' : 'Not found'); return g; });
    // numbers for two groups, written in the opposite order to the key: possible swap of the groups
    const sw = (k.f || []).map(pl).filter(([, al]) => { const ps = al.split('|').map(a => a.split('+')).filter(p => p.length === 2 && p.every(x => /^-?[\d.,]+%?$/.test(x.trim())) && p[0] !== p[1]); if (!ps.length) return false; let rev = false; for (const [x, y] of ps) for (const b of BN) { if (!has(b, x) || !has(b, y)) continue; const at = v => { const r = mk(v); r.lastIndex = 0; const z = r.exec(b); return z ? z.index : -1; }, i = at(x), j = at(y); if (i < j || /from [^.]*$/.test(b.slice(Math.max(0, j - 25), j))) return false; rev = true; } return rev; }).map(x => x[0]);
    if (sw.length && t.w) hold(`Check which group each number belongs to: ${sw.slice(0, 3).join('; ')}`, 100);
    const fp = pct(fx.filter(Boolean).length, fx.length); A.acc = cellPart == null ? fp : fx.length ? cellPart * .7 + fp * .3 : cellPart;
    if (t.w) { const okN = new Set(nums([k.rev ? k.rev.msg : '', ...t.src.map(s => s[1]), k.model, t.aud, t.fmt, t.ti, ...(k.f || []), ...(k.m || [])].join(' '))), ex = uniq(own.flatMap(x => nums(x.replace(/100\s?%\s(safe|effective)/gi, '')))).filter(n => !okN.has(n) && +n > 12); if (ex.length) { hold(`Numbers that are not in the source: ${ex.slice(0, 5).join(', ')}`, 100); pen.acc += Math.min(15, ex.length * 5); add('acc', 'Numbers that are not in the source', 0, ex.slice(0, 8).join(', '), 0); } }
    (k.wrong || []).map(pl).forEach(([l, al]) => { if (found(al, BN)) { pen.acc += 20; hold(l, 69); add('acc', l, 0, 'Remove this figure', 0); } });
    const ms = (k.m || []).map(pl).map(([l, al]) => { const g = found(al, BN, secs); add('com', l, g ? 1 : 0, g ? '' : 'Not found'); return g; });
    if (ms.some(g => !g) && tx) hold(`Missing statement: ${k.m.map(pl).filter((_, i) => !ms[i]).map(x => x[0]).slice(0, 3).join('; ')}`, 100);
    const xb = [...LX.BASEX, ...(k.x || [])].filter(p => p === '!' ? tx.includes('!') : bad(tx, p)); xb.forEach(p => add('com', `Do not use: "${p}"`, 0, 'Found in the text', 0)); if (xb.filter(p => p !== '!').length) hold(`Forbidden wording: ${xb.filter(p => p !== '!').join(', ')}`, 69); if (!xb.length && tx) add('com', 'No forbidden words or claims', 1, '', 0);
    A.com = pct(ms.filter(Boolean).length, ms.length) - xb.length * 20;
    if (k.first) { const [l, al] = pl(k.first), i = BN.findIndex(b => has(b, al)); const g = i >= 0 && i < 5; add('com', l, g ? 1 : 0, g ? '' : 'Move it to the top'); if (!g) pen.com += 20; }
    const jg = (k.j || []).filter(p => has(tx, p)); if (k.j && t.gr && tx) { add('aud', 'Plain words, no unexplained jargon', jg.length ? Math.max(0, 1 - jg.length * .25) : 1, jg.length ? 'Found: ' + jg.join(', ') : '', 2); }
    if (A.str == null) A.str = sc('str'); A.aud = sc('aud'); if (A.ref == null) A.ref = t.refs ? sc('ref') : 100;
    const iss = [], raw = own.join('\n'); const dw = raw.match(/\b([a-z]{2,}) \1\b/i); if (dw && !/^(had|that)$/i.test(dw[1])) iss.push(`Repeated word: "${dw[0]}"`); const ls = R.read ? R.read.long.length : 0; if (ls > 1) iss.push(`${ls} sentences are over 28 words`);
    const ex = (raw.match(/!/g) || []).length; if (ex > 2) iss.push(`${ex} exclamation marks`); const caps = uniq(raw.match(/\b[A-Z]{7,}\b/g) || []); if (caps.length) iss.push(`Words in capitals: ${caps.slice(0, 3).join(', ')}`);
    const US = [['anaemia', 'anemia'], ['centre', 'center'], ['diarrhoea', 'diarrhea'], ['colour', 'color'], ['oestrogen', 'estrogen'], ['randomised', 'randomized'], ['tumour', 'tumor'], ['haemoglobin', 'hemoglobin']].filter(([u, v]) => has(tx, u) && has(tx, v)); if (US.length) iss.push(`Mixed UK and US spelling: ${US[0].join(' and ')}`);
    const low = LX.blocks(a.html).filter(b => b.t === 'p').flatMap(b => sents(b.s)).filter(s => /^[a-z]/.test(s)).length; if (low > 2) iss.push(`${low} sentences start with a small letter`);
    const cp = t.grid && !t.w ? 0 : copied(own, t.src.map(s => s[1].replace(/[|*]/g, ' ')).join(' ')), cl = k.copy ? .12 : .35; let lp = iss.length * 12; if (cp > cl) { lp += 35; hold(`About ${rnd(cp * 100)}% of the text is copied from the source`, 59); iss.push(`About ${rnd(cp * 100)}% of the text is copied from the source`); } R.copied = rnd(cp * 100);
    iss.forEach(i => add('lan', i, 0, '', 0)); if (!iss.length && tx) add('lan', 'No language problems found by the automatic checks', 1, '', 0); A.lan = 100 - lp;
  }
  // second round of a client brief: the revised text and the reply to the client
  if (k.rev && (a.round || 0) >= 1) {
    const rp = String(a.reply || '').split(/\n+/).map(norm).filter(Boolean), all = [rp.join(' ')], bd = t.w ? body(LX.blocks(a.html)).map(b => norm(b.s)) : [], tx2 = bd.join(' . '); let g = 0, n = 0;
    const ck = (l, ok, d, hard) => { n++; if (ok) g++; add('com', `Client round: ${l}`, ok ? 1 : 0, ok ? '' : d || 'Not found'); if (!ok && hard) hold(`Client round: ${l}`, 100); };
    (k.rev.c || []).map(pl).forEach(([l, al]) => ck(l, found(al, bd, [tx2]), 'Not in the revised text', 1));
    (k.rev.x || []).filter(p => bad(tx2, p)).forEach(p => { ck(`"${p}" should have been declined`, false, 'Found in the revised text'); hold(`Client request that should be declined: ${p}`, 69); });
    if (W(a.reply || '').length < 15) { k.rev.r.map(pl).forEach(([l]) => ck(l, false, 'The reply is missing or too short')); hold('No full reply to the client', 100); } else k.rev.r.map(pl).forEach(([l, al]) => ck(l, found(al, all), 'Not in the reply'));
    R.rev = { got: g, of: n }; A.com = (A.com ?? 100) * .6 + pct(g, n) * .4;
  }
  comp = Math.max(0, comp); const wt = LX.weights(t); let s = 0, tw = 0;
  LX.CRIT.forEach(([c], i) => { if (!wt[i]) return; let v = (A[c] ?? 100) - (pen[c] || 0); if (['aud', 'com', 'lan'].includes(c)) v *= comp; R.crit[c] = clamp(v); s += R.crit[c] * wt[i]; tw += wt[i]; }); R.raw = rnd(s / tw); R.score = Math.min(R.raw, cap); R.cap = cap; return R;
};
LX.total = (t, crit, cap = 100) => { const wt = LX.weights(t); let s = 0, tw = 0; LX.CRIT.forEach(([c], i) => { if (wt[i]) { s += (crit[c] || 0) * wt[i]; tw += wt[i]; } }); return Math.min(cap, rnd(s / tw)); };

/* ---------- feedback written from the checks ---------- */
LX.feedback = (t, r) => {
  const N = Object.fromEntries(LX.CRIT), o = [], lst = (x, n = 4) => x.slice(0, n).map(y => '- ' + y).join('\n'), miss = c => r.checks.filter(x => x.c === c && x.ok < 1);
  const good = Object.entries(r.crit).filter(([, v]) => v >= 85).map(([c]) => N[c].toLowerCase()); o.push(good.length ? `What worked well: ${good.join('; ')}.` : 'Thank you for this draft. The points below will make it stronger.');
  if (r.mlr) { o.push(`You found ${r.mlr.hit} of ${r.mlr.hit + r.mlr.miss} problems, with ${r.mlr.fa} false ${r.mlr.fa === 1 ? 'alarm' : 'alarms'}.`); const m = r.checks.filter(x => x.o === 'miss'), f = r.checks.filter(x => x.o === 'fa'); if (m.length) o.push('Missed:\n' + lst(m.map(x => x.l.replace('Missed: ', '').replace(/\."$/, '"') + ' ' + x.d), 6)); if (f.length) o.push('Flagged, but correct:\n' + lst(f.map(x => x.l.replace('False alarm: ', '')))); }
  else {
    const a = miss('acc'), ad = a.filter(x => x.w), an = a.filter(x => !x.w); if (ad.length) o.push('Accuracy. Check these against the source:\n' + lst(ad.map(x => x.l), 6)); if (an.length) o.push(an.map(x => `${x.l}: ${x.d}.`).join('\n'));
    const s = miss('str'); if (s.length) o.push('Structure and format:\n' + lst(s.map(x => x.l + (x.d ? ` (${x.d.toLowerCase()})` : ''))));
    const u = miss('aud'); if (u.length) o.push('Clarity:\n' + lst(u.map(x => x.l + (x.d ? `. ${x.d}` : ''))));
    const f = miss('ref'); if (f.length) o.push('References:\n' + lst(f.map(x => x.l + (x.d ? `. ${x.d}` : '')), 6));
    const c = miss('com'); if (c.length) o.push('Compliance and safety:\n' + lst(c.map(x => x.l), 6)); const l = miss('lan'); if (l.length) o.push('Language:\n' + lst(l.map(x => x.l)));
  }
  if (r.score >= 90) o.push('This is close to ready for a client. Compare it with the model answer and note one thing you would do differently.'); return o.join('\n\n');
};
root.LX = LX; if (typeof module !== 'undefined') module.exports = LX;
})(typeof window !== 'undefined' ? window : globalThis);
