#!/usr/bin/env node
// Статична перевірка модулів js/: кожен іменований імпорт `import { a, b as c } from './x.js'` (і `export { … } from`)
// має бути серед експортів файлу x.js. Ловить перезаписаний чи перейменований модуль до публікації
// (19.12: js/review.js перезаписали іншим модулем — сторінка вправ упала на сайті). Динамічні import() з деструктуризацією
// `const { a } = await import('./x.js')` теж перевіряються. Запуск: node scripts/check-imports.js (у Checks).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(path.join(ROOT, 'js'));
// спершу рядкові коментарі (у них трапляється «audio/*.m4a»), потім блочні
const strip = (s) => s.replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1').replace(/\/\*[\s\S]*?\*\//g, '');
const cache = new Map();
function exportsOf(f) {
  if (cache.has(f)) return cache.get(f);
  const src = strip(fs.readFileSync(f, 'utf8')), out = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) out.add(m[1]);
  for (const m of src.matchAll(/export\s+(?:const|let|var)\s+\{([^}]*)\}/g)) for (const n of m[1].split(',')) { const k = n.split(':').pop().trim().split('=')[0].trim(); if (k) out.add(k); }
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const n of m[1].split(',')) { const p = n.trim().split(/\s+as\s+/); const k = (p[1] || p[0]).trim(); if (k) out.add(k); }
  if (/export\s+default\b/.test(src)) out.add('default');
  for (const m of src.matchAll(/export\s*\*\s*from\s*['"](\.[^'"]+)['"]/g)) { const t = path.resolve(path.dirname(f), m[1]); if (fs.existsSync(t)) for (const k of exportsOf(t)) out.add(k); }
  cache.set(f, out); return out;
}
const errors = [];
for (const f of files) {
  const src = strip(fs.readFileSync(f, 'utf8'));
  const check = (names, spec) => {
    const t = path.resolve(path.dirname(f), spec.split('?')[0]);
    if (!fs.existsSync(t)) { errors.push(`${path.relative(ROOT, f)}: немає файлу ${spec}`); return; }
    const ex = exportsOf(t);
    for (const n of names) if (n && !ex.has(n)) errors.push(`${path.relative(ROOT, f)}: «${n}» немає серед експортів ${path.relative(ROOT, t)}`);
  };
  for (const m of src.matchAll(/(?:import|export)\s*(?:([A-Za-z_$][\w$]*)\s*,\s*)?\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const names = m[2].split(',').map(n => n.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean);
    if (m[1]) names.push('default');
    check(names, m[3]);
  }
  for (const m of src.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) check(['default'], m[2]);
  for (const m of src.matchAll(/(?:const|let)\s*\{([^}]*)\}\s*=\s*await\s+import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    check(m[1].split(',').map(n => n.trim().split(':')[0].trim()).filter(Boolean), m[2]);
  }
}
if (errors.length) { console.error(errors.join('\n')); console.error(`✗ імпорти: ${errors.length}`); process.exit(1); }
console.log(`✓ імпорти: ${files.length} модулів, усі іменовані імпорти знаходять експорти`);
