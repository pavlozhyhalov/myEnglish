// Аудит інтерфейсу (Playwright): усі маршрути як учень, що увійшов (приклад Emma з js/demo.js, як у appstore-screens.mjs), і як гість;
// ширини 390 і 320, світла й темна тема. Знаходить: помилки JS і консолі, вихід за екран, обрізаний текст, слабкий контраст,
// системні select, емодзі замість іконок, зламані зображення, шторки, що відкриваються самі; з AXE=<шлях до axe.min.js> — ще й axe-core
// (контраст, розмір цілей дотику 24 px, назви кнопок і посилань, ARIA — WCAG 2.2 AA).
// Запуск: node scripts/ui-audit.mjs [мова=uk] [маршрути через кому]   SHOTS=<тека> — ще й знімки-аркуші (4 сторінки в ряд).
// Звіт — JSON у stdout. Сервер — у цьому ж процесі (PORT, деф. 8797), Service Worker заблоковано, Supabase обірвано.
import { createServer } from 'node:http';
import { readFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.env.PORT || 8797);
const LANG = process.argv[2] || 'uk';
const SHOTS = process.env.SHOTS || '';
const AXE = process.env.AXE ? await readFile(process.env.AXE, 'utf8') : '';

const ROUTES = (process.argv[3] ? process.argv[3].split(',') : [
  '#/home', '#/today', '#/course', '#/tutor', '#/tutor?chat=shot-chat', '#/tutor?mode=chat', '#/tutor?mode=voice', '#/tutor?mode=check', '#/tutor?mode=drill',
  '#/cards', '#/cards/review', '#/cards/train', '#/vocab', '#/phrases', '#/phrases/travel', '#/grammar', '#/grammar/present-perfect', '#/grammar/a0-be',
  '#/exercises/grammar', '#/exercises/grammar/all', '#/exercises/grammar/review', '#/pronunciation', '#/pronunciation/sounds', '#/abc', '#/abc/spell',
  '#/games', '#/games/articles', '#/games/build', '#/games/detective', '#/games/explain', '#/games/minute', '#/games/rush', '#/games/same', '#/games/wordle',
  '#/fluency', '#/fluency/drill', '#/fluency/gambits', '#/fluency/432', '#/scenarios', '#/listening', '#/listening?tab=dialogues', '#/listen-go',
  '#/reading', '#/reading/library', '#/writing', '#/diary', '#/mistakes', '#/mistakes?practice=due',
  '#/tests', '#/tests/placement', '#/tests/placement?quick=1', '#/tests/weekly', '#/tests/level', '#/tests/lesson', '#/course/test/final',
  '#/progress', '#/analysis', '#/report', '#/session', '#/settings', '#/profile', '#/friends', '#/friends/chats', '#/feedback', '#/feedback?kind=other',
  '#/premium', '#/about', '#/about/privacy', '#/about/terms', '#/about/licenses', '#/about/ai', '#/support', '#/welcome', '#/welcome?step=level',
]);
const GUEST = ['#/home', '#/today', '#/tutor', '#/cards', '#/grammar', '#/progress', '#/settings', '#/auth', '#/auth?tab=up', '#/auth/forgot', '#/welcome', '#/premium', '#/support'];

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = join(ROOT, p);
    if (!f.startsWith(ROOT) || !(await stat(f)).isFile()) throw 0;
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' });
    res.end(await readFile(f));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(PORT, r));

const now = new Date(), iso = (m) => new Date(now - m * 60e3).toISOString();
const CHAT = { id: 'shot-chat', mode: 'chat', title: 'Weekend plans', created_at: iso(14), updated_at: iso(2), seconds: 540, meta: {},
  messages: [
    { role: 'model', text: 'Hi Emma! How was your weekend? Did you do anything fun?' },
    { role: 'user', text: 'It was great! I go to the mountains with my friends.' },
    { role: 'model', text: 'That sounds amazing! Which mountains did you visit, and how long did you stay?', fixes: [{ wrong: 'I go', right: 'I went' }] },
  ] };
async function patchedDemo() {
  let s = await readFile(join(ROOT, 'js/demo.js'), 'utf8');
  s = s.replace(/if \(user\(\)\) return;/g, '').replace(/if \(!user\(\) && store\.demoActive\(\)\)/g, 'if (store.demoActive())')
    .replace(/if \(s\) \{ if \(store\.demoActive\(\)\) \{ store\.setDemo\(null\); rerender\(\); \} \}/, 'if (s) {}')
    .replace('profile: { level: LEVEL,', "profile: { about: { name: 'Emma', address: 'Emma' }, aiConsent: { v: 2, at: placedAt, age18: true }, level: LEVEL,")
    .replace('reviews: reviews(cardRows, sess, rng(7)),', 'reviews: reviews(cardRows, sess, rng(7)), tutor_chats: [' + JSON.stringify(CHAT) + '],');
  if (!s.includes('shot-chat')) throw new Error('js/demo.js змінився — оновіть підміну (як у scripts/appstore-screens.mjs)');
  return s;
}
const SESSION = JSON.stringify({ access_token: 'audit', refresh_token: 'audit', token_type: 'bearer', expires_in: 3600,
  expires_at: 4102444800, user: { id: '00000000-0000-4000-8000-0000000000e1', email: 'emma@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: {} } });

// ---------- перевірки в сторінці ----------
function inspect() {
  const vw = innerWidth, out = { over: false, offscreen: [], clipped: [], select: 0, emoji: [], broken: [], sheet: null };
  const vis = (el) => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && +cs.opacity > 0.05; };
  const txt = (el) => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('').trim();
  const label = (el) => (txt(el) || el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
  const clipX = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowX; if (o !== 'visible') return true; } return false; };
  out.over = document.documentElement.scrollWidth > vw + 1;
  const page = document.querySelector('[data-page]:not([hidden])') || document.body;
  const all = [...document.body.querySelectorAll('*')].filter(el => !el.closest('svg,script,style,[hidden],[aria-hidden="true"]'));
  for (const el of all) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el), t = txt(el);
    if (el.tagName === 'SELECT') out.select++;
    if (el.tagName === 'IMG' && el.complete && !el.naturalWidth) out.broken.push(el.getAttribute('src'));
    if ((r.right > vw + 1 || r.left < -1) && cs.position !== 'fixed' && !clipX(el) && (t || /^(BUTTON|A|INPUT|IMG)$/.test(el.tagName))) out.offscreen.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} «${label(el)}» ${Math.round(r.left)}..${Math.round(r.right)}`);
    if (t && !el.classList.contains('sr-only') && cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis' && !/^(INPUT|TEXTAREA)$/.test(el.tagName) && !['auto', 'scroll'].includes(cs.overflowX))
      out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} «${label(el)}» (по ширині)`);
    if (t && !el.classList.contains('sr-only') && cs.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 3 && cs.webkitLineClamp === 'none' && !['auto', 'scroll'].includes(cs.overflowY))
      out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} «${label(el)}» (по висоті ${el.scrollHeight}/${el.clientHeight})`);
    if (t && /\p{Extended_Pictographic}/u.test(t.replace(/[©®™↔→←↑↓↗↘•·✓✔︎]/g, ''))) out.emoji.push(t.slice(0, 40));
  }
  const sh = document.querySelector('.sheet:not([hidden]), [role=dialog]');
  if (sh && vis(sh)) out.sheet = (sh.querySelector('h2,h3,.sheet-title')?.textContent || sh.textContent || '').trim().slice(0, 60);
  for (const k of ['offscreen', 'clipped', 'emoji', 'broken']) out[k] = [...new Set(out[k])].slice(0, 12);
  void page;
  return out;
}

// Тексти у видимій частині екрана: колір (з прозорістю всіх предків), розмір, рамка — для піксельного контрасту
function textBoxes() {
  const out = [];
  const txt = (el) => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.nodeValue).join('').trim();
  for (const el of document.body.querySelectorAll('*')) {
    if (el.closest('svg,script,style,[hidden],[aria-hidden="true"],.sr-only,[disabled],[aria-disabled="true"],input,textarea')) continue;
    const t = txt(el); if (!t || !/[\p{L}\p{N}]/u.test(t)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') continue;
    let op = 1; for (let a = el; a; a = a.parentElement) op *= +getComputedStyle(a).opacity;
    if (op < 0.05) continue;
    // місце, де стоїть сам текст (без великих відступів): перший текстовий вузол
    const rng = document.createRange(); const n = [...el.childNodes].find(n => n.nodeType === 3 && n.nodeValue.trim()); rng.selectNodeContents(n);
    const tr = rng.getBoundingClientRect();
    // текст під плаваючою панеллю чи шторкою не судимо: у центрі має бути сам елемент
    const hit = document.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2);
    if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) continue;
    out.push({ x: Math.max(0, tr.left - 2), y: Math.max(0, tr.top - 1), w: Math.min(tr.width + 4, innerWidth - tr.left), h: tr.height + 2, color: cs.color, op,
      size: parseFloat(cs.fontSize), weight: +cs.fontWeight, cls: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`, t: t.slice(0, 30) });
  }
  return out.slice(0, 500);
}

// Контраст за пікселями знімка: тло — найчастіший колір у рамці тексту, далекий від кольору тексту
async function contrastScan(arg) {
  const { b64, items } = arg;
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const parse = (c) => { const m = c.match(/[\d.]+/g) || [0, 0, 0, 1]; return [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const L1 = lum(a), L2 = lum(b); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); };
  const bad = [];
  for (const it of items) {
    const w = Math.max(1, Math.floor(it.w)), h = Math.max(1, Math.floor(it.h));
    const d = cx.getImageData(Math.floor(it.x), Math.floor(it.y), w, h).data;
    const [cr, cg, cb, ca] = parse(it.color);
    const counts = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const p = [d[i], d[i + 1], d[i + 2]];
      if (Math.abs(p[0] - cr) + Math.abs(p[1] - cg) + Math.abs(p[2] - cb) < 60) continue;
      const k = (p[0] >> 3) << 10 | (p[1] >> 3) << 5 | (p[2] >> 3);
      const c = counts.get(k); if (c) { c.n++; } else counts.set(k, { n: 1, p });
    }
    let best = null; for (const c of counts.values()) if (!best || c.n > best.n) best = c;
    if (!best || best.n < (w * h) * 0.25) continue;            // тло неоднорідне (фото, градієнт під текстом) — не судимо
    const bg = best.p, a = ca * it.op;
    const fg = [cr * a + bg[0] * (1 - a), cg * a + bg[1] * (1 - a), cb * a + bg[2] * (1 - a)];
    const rt = ratio(fg, bg), big = it.size >= 24 || (it.size >= 18.66 && it.weight >= 700);
    if (rt < (big ? 3 : 4.5)) bad.push({ rt: +rt.toFixed(2), cls: it.cls, t: it.t, size: Math.round(it.size), fg: fg.map(Math.round).join(','), bg: bg.join(',') });
  }
  return bad;
}

const browser = await pw.chromium.launch();
const demoJs = await patchedDemo();
if (SHOTS) await mkdir(SHOTS, { recursive: true });
const report = {};
const shots = [];

async function run({ guest, width, scheme, routes }) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', colorScheme: scheme, bypassCSP: !!AXE,
    locale: LANG, timezoneId: 'Europe/Warsaw', isMobile: true, hasTouch: true });
  await ctx.route(/supabase\.co|googleapis|gstatic/, r => r.abort());
  if (!guest) await ctx.route(/\/js\/demo\.js(\?|$)/, r => r.fulfill({ contentType: 'text/javascript', body: demoJs }));
  await ctx.addInitScript(([sess, lang, guest]) => {
    try {
      if (!guest) localStorage.setItem('me-auth', sess);
      localStorage.setItem('me:lang', lang); if (lang !== 'uk') localStorage.setItem('me:lang-preview', '1');
      localStorage.setItem('me:tour-done', '1'); localStorage.setItem('me:installed', '1'); localStorage.setItem('me:notify-off', new Date().toISOString());
    } catch { /* */ }
  }, [SESSION, LANG, guest]);
  const page = await ctx.newPage();
  let errs = [];
  page.on('pageerror', e => errs.push('JS: ' + e.message.slice(0, 160)));
  page.on('console', m => { if (m.type() === 'error' && !/net::ERR_FAILED|Failed to load resource|supabase|ERR_INTERNET/.test(m.text())) errs.push('console: ' + m.text().slice(0, 160)); });
  for (const r of routes) {
    errs = [];
    await page.goto(`http://localhost:${PORT}/${r}`, { waitUntil: 'load' }).catch(e => errs.push('goto: ' + e.message.slice(0, 80)));
    await page.waitForTimeout(1600);
    let res;
    try { res = await page.evaluate(inspect); } catch (e) { res = { fail: e.message.slice(0, 120) }; }
    if (AXE) {
      try {
        await page.addScriptTag({ content: AXE });
        res.axe = await page.evaluate(async () => {
          const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] }, resultTypes: ['violations'] });
          return r.violations.map(v => `${v.id} ×${v.nodes.length}: ` + v.nodes.slice(0, 3).map(n => `${n.target.join(' ')}${n.any[0]?.data?.contrastRatio ? ' ' + n.any[0].data.contrastRatio : ''}`).join(' | '));
        });
      } catch (e) { res.axe = ['axe: ' + e.message.slice(0, 100)]; }
    }
    // контраст: до трьох екранів вниз
    try {
      const seen = new Set(); res.contrast = [];
      const total = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < Math.min(total, 3 * 800); y += 800) {
        await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(120);
        const items = await page.evaluate(textBoxes);
        const b64 = (await page.screenshot({ type: 'png' })).toString('base64');
        for (const b of await page.evaluate(contrastScan, { b64, items })) {
          const k = b.cls + b.fg + b.bg; if (seen.has(k)) continue; seen.add(k);
          res.contrast.push(`${b.rt} ${b.cls} «${b.t}» ${b.size}px fg ${b.fg} bg ${b.bg}`);
        }
      }
      res.contrast = res.contrast.slice(0, 12);
      await page.evaluate(() => window.scrollTo(0, 0));
    } catch (e) { res.contrast = ['scan: ' + e.message.slice(0, 100)]; }
    const issues = Object.fromEntries(Object.entries({ ...res, errs }).filter(([, v]) => (Array.isArray(v) ? v.length : !!v)));
    if (Object.keys(issues).length) report[`${guest ? 'гість' : 'учень'} ${width} ${scheme} ${r}`] = issues;
    if (SHOTS && width === 390) {
      await page.addStyleTag({ content: '*{caret-color:transparent!important}' }).catch(() => {});
      const h = Math.min(1800, await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 844));
      await page.setViewportSize({ width, height: Math.max(844, h) });
      await page.waitForTimeout(250);
      shots.push({ name: `${guest ? 'g' : 's'}-${scheme}-${r}`, png: await page.screenshot({ type: 'png' }) });
      await page.setViewportSize({ width, height: 844 });
    }
  }
  await ctx.close();
}

for (const scheme of ['light', 'dark']) {
  await run({ guest: false, width: 390, scheme, routes: ROUTES });
  await run({ guest: true, width: 390, scheme, routes: GUEST });
}
await run({ guest: false, width: 320, scheme: 'light', routes: ROUTES });

if (SHOTS) {
  // аркуші по 4 сторінки: підпис маршруту над кожною
  const ctx = await browser.newContext({ viewport: { width: 4 * 400, height: 1900 }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  for (let i = 0; i < shots.length; i += 4) {
    const part = shots.slice(i, i + 4);
    await pg.setContent(`<body style="margin:0;background:#888;display:flex;gap:10px;align-items:flex-start;font:14px sans-serif">${part.map(s =>
      `<div style="width:390px"><div style="background:#000;color:#fff;padding:4px">${s.name.replace(/</g, '')}</div><img style="display:block;width:390px" src="data:image/png;base64,${s.png.toString('base64')}"></div>`).join('')}</body>`);
    await pg.waitForTimeout(150);
    const h = await pg.evaluate(() => document.body.scrollHeight);
    await pg.setViewportSize({ width: 4 * 400, height: Math.min(1900, h) });
    await pg.screenshot({ path: join(SHOTS, `sheet-${String(i / 4 + 1).padStart(2, '0')}.png`) });
  }
  await ctx.close();
  await writeFile(join(SHOTS, 'index.txt'), shots.map((s, i) => `${String(Math.floor(i / 4) + 1).padStart(2, '0')} ${s.name}`).join('\n'));
}
console.log(JSON.stringify(report, null, 1));
await browser.close();
server.close();
