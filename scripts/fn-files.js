#!/usr/bin/env node
// Файли edge-функції для деплою НАПРЯМУ (без імпорту з raw.githubusercontent — після 30.12 репозиторій приватний).
// node scripts/fn-files.js <fn>            → список файлів і розмір
// node scripts/fn-files.js <fn> --json     → JSON [{name, content}] для Supabase MCP deploy_edge_function (entrypoint index.ts)
// node scripts/fn-files.js <fn> --abs      → шляхи від кореня репозиторію (для .github/workflows/functions.yml)
// Імена — відносно теки функції: index.ts, ../_shared/http.ts (так їх і бачить Deno після деплою).
const fs = require('fs'), path = require('path');
const fn = process.argv[2];
if (!fn) { console.error('usage: fn-files.js <fn> [--json]'); process.exit(1); }
const root = path.join(__dirname, '..', 'supabase', 'functions');
const base = path.join(root, fn);
const seen = new Map();
function walk(file) {
  if (seen.has(file)) return;
  const src = fs.readFileSync(file, 'utf8');
  seen.set(file, src);
  const re = /(?:import|export)[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|import\s+['"](\.{1,2}\/[^'"]+)['"]/g;
  for (const m of src.matchAll(re)) walk(path.resolve(path.dirname(file), m[1] || m[2] || m[3]));
}
walk(path.join(base, 'index.ts'));
const files = [...seen].map(([f, content]) => ({ name: path.relative(base, f).split(path.sep).join('/'), content }));
if (process.argv.includes('--abs')) console.log(files.map(f => path.relative(path.join(root, '..', '..'), path.resolve(base, f.name)).split(path.sep).join('/')).join('\n'));
else if (process.argv.includes('--json')) process.stdout.write(JSON.stringify(files));
else { for (const f of files) console.log(`${String(f.content.length).padStart(7)}  ${f.name}`); console.log(`${files.reduce((s, f) => s + f.content.length, 0)} байт, ${files.length} файлів`); }
