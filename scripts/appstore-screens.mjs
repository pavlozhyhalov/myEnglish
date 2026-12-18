// Скріншоти для App Store (iPhone 6.9": 1320×2868) — справжні екрани застосунку з підписом угорі, 8 мовами.
// Запуск: node scripts/appstore-screens.mjs [мови через кому] [екрани через кому]   (за замовчуванням — усі)
// Результат: docs/appstore/screens/<мова>-<екран>.jpg. Сервер — у цьому ж процесі (порт 8796 або PORT), Service Worker заблоковано,
// запити до Supabase обірвано. Учень «увійшов» (фальшива сесія me-auth) і має дані прикладу з js/demo.js (підмінено лише в браузері,
// файли репозиторію не змінюються): ім'я Emma, B1, серія, картки, уроки, помилки.
import { createServer } from 'node:http';
import { readFile, mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs/appstore/screens');
const PORT = +(process.env.PORT || 8796);    // 8786 часто зайнятий іншими перевірками
const W = 440, H = 956, DPR = 3;          // iPhone 16/17 Pro Max: 440×956 pt → 1320×2868 px

const LANGS = (process.argv[2] || 'uk,en,es,pt,tr,pl,ru,de').split(',');
// мова застосунку → суфікс файлу (як було: pt, а в App Store Connect — Portuguese (Brazil))
const SHOTS = [
  { id: 'home', hash: '#/' },
  { id: 'tutor', hash: '#/tutor?chat=shot-chat' },
  { id: 'course', hash: '#/course' },
  { id: 'today', hash: '#/today' },
  { id: 'cards', hash: '#/cards' },
  { id: 'grammar', hash: '#/grammar' },
  { id: 'reading', hash: '#/reading' },
  { id: 'premium', hash: '#/premium' },
];
const ONLY = process.argv[3] ? new Set(process.argv[3].split(',')) : null;

// Підписи: [заголовок, підзаголовок]
const CAP = {
  home: {
    uk: ['Англійська щодня', 'План на день за вашим рівнем'], en: ['English every day', 'A daily plan for your level'],
    es: ['Inglés cada día', 'Un plan diario para tu nivel'], pt: ['Inglês todo dia', 'Um plano diário para o seu nível'],
    tr: ['Her gün İngilizce', 'Seviyenize göre günlük plan'], pl: ['Angielski codziennie', 'Plan dnia na Twoim poziomie'],
    ru: ['Английский каждый день', 'План на день под ваш уровень'],
    de: ['Englisch jeden Tag', 'Ein Tagesplan für dein Niveau'] },
  tutor: {
    uk: ['Говоріть з AI-вчителем', 'Голосом і в чаті, з виправленнями'], en: ['Talk to an AI tutor', 'By voice or chat, with corrections'],
    es: ['Habla con un profesor IA', 'Por voz o chat, con correcciones'], pt: ['Fale com um professor IA', 'Por voz ou chat, com correções'],
    tr: ['AI öğretmenle konuşun', 'Sesli ya da yazılı, düzeltmelerle'], pl: ['Rozmawiaj z nauczycielem AI', 'Głosem lub na czacie, z poprawkami'],
    ru: ['Говорите с AI-учителем', 'Голосом и в чате, с исправлениями'],
    de: ['Sprich mit dem KI-Lehrer', 'Per Stimme oder Chat, mit Korrekturen'] },
  course: {
    uk: ['Англійська з нуля', 'Курс від перших звуків до A1'], en: ['English from zero', 'A course from first sounds to A1'],
    es: ['Inglés desde cero', 'Un curso de los primeros sonidos a A1'], pt: ['Inglês do zero', 'Um curso dos primeiros sons ao A1'],
    tr: ['Sıfırdan İngilizce', 'İlk seslerden A1’e bir kurs'], pl: ['Angielski od zera', 'Kurs od pierwszych dźwięków do A1'],
    ru: ['Английский с нуля', 'Курс от первых звуков до A1'],
    de: ['Englisch von null', 'Ein Kurs von den ersten Lauten bis A1'] },
  today: {
    uk: ['Короткі заняття', 'Слова, правило й розмова — за 15 хв'], en: ['Short daily sessions', 'Words, a rule and a talk in 15 min'],
    es: ['Sesiones cortas', 'Palabras, una regla y una charla en 15 min'], pt: ['Sessões curtas', 'Palavras, uma regra e uma conversa em 15 min'],
    tr: ['Kısa günlük dersler', '15 dakikada kelime, kural ve sohbet'], pl: ['Krótkie lekcje', 'Słowa, reguła i rozmowa w 15 min'],
    ru: ['Короткие занятия', 'Слова, правило и разговор — за 15 мин'],
    de: ['Kurze Lerneinheiten', 'Wörter, Regel und Gespräch in 15 Min.'] },
  cards: {
    uk: ['Слова надовго', 'Картки з інтервальним повторенням'], en: ['Words that stick', 'Spaced-repetition flashcards'],
    es: ['Palabras que se quedan', 'Tarjetas con repetición espaciada'], pt: ['Palavras que ficam', 'Cartões com repetição espaçada'],
    tr: ['Kalıcı kelimeler', 'Aralıklı tekrar kartları'], pl: ['Słowa na dłużej', 'Fiszki z powtórkami w odstępach'],
    ru: ['Слова надолго', 'Карточки с интервальным повторением'],
    de: ['Wörter, die bleiben', 'Karten mit verteilter Wiederholung'] },
  grammar: {
    uk: ['Граматика з нуля до C1', 'Коротко: коли й навіщо'], en: ['Grammar from zero to C1', 'Short: when and why'],
    es: ['Gramática de cero a C1', 'Breve: cuándo y para qué'], pt: ['Gramática do zero ao C1', 'Curto: quando e por quê'],
    tr: ['Sıfırdan C1’e dilbilgisi', 'Kısa: ne zaman ve neden'], pl: ['Gramatyka od zera do C1', 'Krótko: kiedy i po co'],
    ru: ['Грамматика с нуля до C1', 'Коротко: когда и зачем'],
    de: ['Grammatik von null bis C1', 'Kurz: wann und wozu'] },
  reading: {
    uk: ['Читайте й слухайте', 'Тексти за рівнями й живі голоси'], en: ['Read and listen', 'Graded texts and natural voices'],
    es: ['Lee y escucha', 'Textos por niveles y voces naturales'], pt: ['Leia e ouça', 'Textos por nível e vozes naturais'],
    tr: ['Okuyun ve dinleyin', 'Seviyeli metinler ve doğal sesler'], pl: ['Czytaj i słuchaj', 'Teksty według poziomów i naturalne głosy'],
    ru: ['Читайте и слушайте', 'Тексты по уровням и живые голоса'],
    de: ['Lesen und hören', 'Texte nach Niveau und echte Stimmen'] },
  premium: {
    uk: ['Більше розмов з вчителем', 'Plus, Premium або Max'], en: ['More time with your tutor', 'Plus, Premium or Max'],
    es: ['Más tiempo con tu profesor', 'Plus, Premium o Max'], pt: ['Mais tempo com o professor', 'Plus, Premium ou Max'],
    tr: ['Öğretmenle daha çok sohbet', 'Plus, Premium veya Max'], pl: ['Więcej rozmów z nauczycielem', 'Plus, Premium lub Max'],
    ru: ['Больше разговоров с учителем', 'Plus, Premium или Max'],
    de: ['Mehr Zeit mit dem KI-Lehrer', 'Plus, Premium oder Max'] },
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.m4a': 'audio/mp4', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = join(ROOT, p);
    if (!f.startsWith(ROOT) || !(await stat(f)).isFile()) throw 0;
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'access-control-allow-origin': '*' });
    res.end(await readFile(f));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(PORT, r));

// Розмова з вчителем для екрана «Вчитель» (англійською — однакова для всіх мов; виправлення — як від AI)
const now = new Date(), iso = (m) => new Date(now - m * 60e3).toISOString();
const CHAT = { id: 'shot-chat', mode: 'chat', title: 'Weekend plans', created_at: iso(14), updated_at: iso(2), seconds: 540, meta: {},
  messages: [
    { role: 'model', text: 'Hi Emma! How was your weekend? Did you do anything fun?' },
    { role: 'user', text: 'It was great! I go to the mountains with my friends.' },
    { role: 'model', text: 'That sounds amazing! Which mountains did you visit, and how long did you stay?', fixes: [{ wrong: 'I go', right: 'I went' }] },
    { role: 'user', text: 'We visited the Carpathians. We stayed there for three days.' },
    { role: 'model', text: 'Perfect, both sentences are correct! What was the best moment of the trip?' },
  ] };

// Дані прикладу для «учня, що увійшов»: js/demo.js без перевірок user() + ім'я й позначки згод
async function patchedDemo() {
  let s = await readFile(join(ROOT, 'js/demo.js'), 'utf8');
  s = s.replace(/if \(user\(\)\) return;/g, '').replace(/if \(!user\(\) && store\.demoActive\(\)\)/g, 'if (store.demoActive())')
    .replace(/if \(s\) \{ if \(store\.demoActive\(\)\) \{ store\.setDemo\(null\); rerender\(\); \} \}/, 'if (s) {}')
    .replace('profile: { level: LEVEL,', "profile: { about: { name: 'Emma', address: 'Emma' }, aiConsent: { v: 2, at: placedAt, age18: true }, level: LEVEL,")
    .replace('reviews: reviews(cardRows, sess, rng(7)),', 'reviews: reviews(cardRows, sess, rng(7)), tutor_chats: [' + JSON.stringify(CHAT) + '],');
  if (!s.includes('shot-chat')) throw new Error('js/demo.js змінився — оновіть підміну в scripts/appstore-screens.mjs');
  return s;
}
const SESSION = JSON.stringify({ access_token: 'screens', refresh_token: 'screens', token_type: 'bearer', expires_in: 3600,
  expires_at: 4102444800, user: { id: '00000000-0000-4000-8000-0000000000e1', email: 'emma@example.com', aud: 'authenticated', role: 'authenticated', user_metadata: {} } });

const browser = await pw.chromium.launch();
await mkdir(OUT, { recursive: true });
const demoJs = await patchedDemo();

async function raw(lang, shot, prices = null) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, serviceWorkers: 'block', colorScheme: 'light',
    locale: lang === 'pt' ? 'pt-BR' : lang, timezoneId: 'Europe/Warsaw', isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  await ctx.route(/supabase\.co|googleapis|gstatic/, r => r.abort());
  // екран курсу — учень-початківець (Pre-A1), щоб не було картки «Ваш рівень — B1»
  const dj = shot.id === 'course' ? demoJs.replace("const LEVEL = 'B1';", "const LEVEL = 'A0';") : demoJs;
  await ctx.route(/\/js\/demo\.js(\?|$)/, r => r.fulfill({ contentType: 'text/javascript', body: dj }));
  if (shot.id === 'premium') {
    // як у збірці для Apple: перемикач запуску (js/config.js LAUNCH.subscriptions) увімкнено
    const cj = (await readFile(join(ROOT, 'js/config.js'), 'utf8')).replace('subscriptions: false', 'subscriptions: true');
    if (!cj.includes('subscriptions: true')) throw new Error('LAUNCH.subscriptions не знайдено в js/config.js');
    await ctx.route(/\/js\/config\.js(\?|$)/, r => r.fulfill({ contentType: 'text/javascript', body: cj }));
  }
  // як у застосунку iPhone: Capacitor без справжніх плагінів; покупки — товари без цін (ціни в скріншотах Apple не радить)
  await ctx.addInitScript(() => {
    const ok = async () => ({});
    const ids = ['plus.monthly', 'premium.monthly', 'premium.yearly', 'max.monthly', 'max.yearly'].map(x => 'com.speakavo.app.' + x);
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {
      Haptics: { impact: ok }, StatusBar: { setStyle: ok },
      SpeakavoPurchases: { getProducts: async () => ({ products: ids.map(id => ({ id, ...(window.__shotPrices?.[id] || {}) })) }), pending: async () => ({ transactions: [] }), addListener: () => ({ remove() {} }), finish: ok },
    } };
  });
  await ctx.addInitScript(([sess, lang]) => {
    try {
      localStorage.setItem('me-auth', sess); localStorage.setItem('me:lang', lang);
      localStorage.setItem('me:tour', 'done'); localStorage.setItem('me:installed', '1');
      localStorage.setItem('me:notify-off', new Date().toISOString());   // картка «Увімкнути нагадування» — не для магазину
    } catch { /* */ }
  }, [SESSION, lang]);
  if (prices) await ctx.addInitScript((p) => { window.__shotPrices = p; }, prices);
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${PORT}/${shot.hash}`, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(2500);
  // шторки (оновлені Умови, підказки), тости й банери — не для магазину
  await page.addStyleTag({ content: '.sheet,.sheet-wrap,.sheet-backdrop,.backdrop,.toast,.toasts,.tour,.banner-install,.offline-bar{display:none!important} *{caret-color:transparent!important}' });
  // плейсхолдер поля вчителя лишається українським (вада перекладу атрибутів, повідомлено) — для знімка перекладаємо тим самим словником
  await page.evaluate(async () => {
    try { const m = await import('/js/i18n.js'); document.querySelectorAll('[placeholder]').forEach(e => { e.placeholder = m.t(e.placeholder); }); } catch { /* */ }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
  const png = await page.screenshot({ type: 'png' });
  await ctx.close();
  return png;
}

// Композиція: тло бренду, підпис угорі, екран із заокругленими кутами
async function compose(lang, shot, png) {
  const [title, sub] = CAP[shot.id][lang];
  const ctx = await browser.newContext({ viewport: { width: 1320, height: 2868 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const f = (n) => `url(http://localhost:${PORT}/fonts/${n}) format('woff2')`;
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:Head;src:${f('days-one-cyrillic-400-normal.woff2')};unicode-range:U+0400-04FF}
    @font-face{font-family:Head;src:${f('days-one-latin-400-normal.woff2')};unicode-range:U+0000-00FF,U+2019}
    @font-face{font-family:Onest;font-weight:500;src:${f('onest-cyrillic-500-normal.woff2')};unicode-range:U+0400-04FF}
    @font-face{font-family:Onest;font-weight:500;src:${f('onest-latin-500-normal.woff2')};unicode-range:U+0000-00FF,U+2013-2019}
    @font-face{font-family:Onest;font-weight:500;src:${f('onest-latin-ext-500-normal.woff2')};unicode-range:U+0100-024F}
    @font-face{font-family:Onest;font-weight:600;src:${f('onest-latin-600-normal.woff2')};unicode-range:U+0000-00FF,U+2013-2019}
    @font-face{font-family:Onest;font-weight:600;src:${f('onest-latin-ext-600-normal.woff2')};unicode-range:U+0100-024F}
    body.ext h1{font-family:Onest,sans-serif;font-weight:600;letter-spacing:-.01em}
    html,body{margin:0;width:1320px;height:2868px;overflow:hidden}
    body{background:radial-gradient(120% 60% at 50% 0%,#2F56D9 0%,#1E3A9E 45%,#0B1533 100%);font-family:Onest,sans-serif;color:#fff;position:relative}
    .cap{position:absolute;top:150px;left:90px;right:90px;text-align:center}
    h1{font-family:Head,Onest,sans-serif;font-weight:400;font-size:104px;line-height:1.08;margin:0 0 34px;letter-spacing:.005em}
    p{font-weight:500;font-size:56px;line-height:1.25;margin:0;color:rgba(255,255,255,.82)}
    .shot{position:absolute;left:50%;top:640px;width:1100px;transform:translateX(-50%);border-radius:84px;overflow:hidden;
      box-shadow:0 60px 140px rgba(0,0,0,.45),0 0 0 14px rgba(255,255,255,.14)}
    .shot img{display:block;width:100%}
  </style></head><body><div class="cap"><h1></h1><p></p></div><div class="shot"><img></div></body></html>`);
  await page.evaluate(([t, s, src]) => {
    if (/[\u0100-\u024F]/.test(t)) document.body.classList.add('ext');
    document.querySelector('h1').textContent = t; document.querySelector('p').textContent = s;
    document.querySelector('img').src = src;
  }, [title, sub, 'data:image/png;base64,' + png.toString('base64')]);
  await page.evaluate(() => Promise.all([document.fonts.ready, new Promise(r => { const i = document.querySelector('img'); i.complete ? r() : i.onload = r; })]));
  // довгий заголовок — менший кегль, щоб не більше двох рядків
  // заголовок — в один рядок, якщо влазить від 84 px; інакше два рівні рядки (text-wrap: balance), дефіс не рве рядок
  await page.evaluate(() => {
    const h = document.querySelector('h1'); h.textContent = h.textContent.replace(/(\S)-(\S)/g, '$1\u2060-\u2060$2');
    const one = () => h.offsetHeight < h.style.fontSize.replace('px', '') * 1.6;
    let fs = 104; h.style.fontSize = fs + 'px';
    while (!one() && fs > 84) { fs -= 2; h.style.fontSize = fs + 'px'; }
    if (!one()) { fs = 100; h.style.fontSize = fs + 'px'; h.style.textWrap = 'balance'; while (h.offsetHeight > fs * 1.1 * 2 + 4 && fs > 70) { fs -= 4; h.style.fontSize = fs + 'px'; } }
  });
  const file = join(OUT, `${lang}-${shot.id}.jpg`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
  await ctx.close();
  return file;
}

for (const lang of LANGS) {
  for (const shot of SHOTS) {
    if (ONLY && !ONLY.has(shot.id)) continue;
    const png = await raw(lang, shot);
    console.log(await compose(lang, shot, png));
    // App Store Connect → кожна підписка й «+30 хв» → Review Information → Screenshot: простий знімок екрана покупки, без підпису (2026-12-11)
    if (shot.id === 'premium' && lang === 'en') {
      const { writeFile } = await import('node:fs/promises');
      // ціни — базові США з docs/owner/pricing-policy.pdf (рецензент Apple бачить ціни свого Sandbox-магазину); пробний тиждень — як у Premium і Max
      const P = (price, trial) => ({ displayPrice: price, ...(trial ? { trial: '1 week', trialDays: 7 } : {}) });
      const iapPng = await raw(lang, shot, { 'com.speakavo.app.plus.monthly': P('$8.99'), 'com.speakavo.app.premium.monthly': P('$14.99', 1),
        'com.speakavo.app.premium.yearly': P('$149.99', 1), 'com.speakavo.app.max.monthly': P('$29.99', 1), 'com.speakavo.app.max.yearly': P('$299.99', 1) });
      const iap = join(OUT, 'en-iap-review.png'); await writeFile(iap, iapPng); console.log(iap);
    }
  }
}
await browser.close();
server.close();
