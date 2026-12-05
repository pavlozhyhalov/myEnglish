// Перевірка лімітів App Store Connect для docs/appstore/listing.md (7 мов): назва/підзаголовок ≤ 30, рекламний ≤ 170,
// опис ≤ 4000 символів, ключові слова ≤ 100 байтів UTF-8 (з запасом для кирилиці), без пробілу після коми й без слів з назви.
import { readFileSync } from 'node:fs';
const md = readFileSync(new URL('../docs/appstore/listing.md', import.meta.url), 'utf8');
const parts = md.split(/^## /m).slice(1).filter(p => /\*\*(Name|Назва):\*\*/.test(p));
let bad = 0;
const len = (s) => [...s].length;
for (const p of parts) {
  const lang = p.split('\n')[0].trim();
  const f = (re) => (p.match(re) || [, ''])[1].trim();
  const name = f(/\*\*(?:Name|Назва):\*\*\s*(.+)/), sub = f(/\*\*(?:Subtitle|Підзаголовок):\*\*\s*(.+)/);
  const kw = f(/\*\*(?:Keywords|Ключові слова):\*\*\s*(.+)/), promo = f(/\*\*(?:Promotional text|Рекламний текст):\*\*\s*(.+)/);
  const desc = (p.split(/\*\*(?:Description|Опис):\*\*\s*\n/)[1] || '').replace(/\n---\s*$/s, '').trim();
  const kwBytes = Buffer.byteLength(kw, 'utf8');
  const nameWords = new Set((name + ' ' + sub).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
  const dup = kw.toLowerCase().split(',').filter(w => nameWords.has(w));
  const rows = [['name', len(name), 30], ['subtitle', len(sub), 30], ['keywords(bytes)', kwBytes, 100], ['promo', len(promo), 170], ['description', len(desc), 4000]];
  const errs = rows.filter(([, n, max]) => !n || n > max).map(([k, n, max]) => `${k} ${n}/${max}`);
  if (/, /.test(kw)) errs.push('keywords: пробіл після коми');
  if (dup.length) errs.push('keywords повторюють назву: ' + dup.join(','));
  if (!/speakavo\.com\/#\/about\/terms/.test(desc) || !/speakavo\.com\/#\/about\/privacy/.test(desc)) errs.push('опис без посилань на Умови й Політику');
  console.log(`${lang.padEnd(40)} ${rows.map(([k, n, max]) => `${k} ${n}/${max}`).join(' · ')}${errs.length ? '  ✗ ' + errs.join('; ') : '  ok'}`);
  bad += errs.length;
}
if (parts.length !== 7) { console.log(`мов: ${parts.length}, очікується 7`); bad++; }
process.exit(bad ? 1 : 0);
