import { assertEquals, assert, assertRejects } from 'jsr:@std/assert@1';
import { retryAfterMs, thinkingConfig, generate, streamText, candidateText, isCooled } from './gemini.ts';
import { isoWeek, readFocus, latinName, readMemory, readHistory, sessionFocus, basePrompt, modePrompt, metaPrompt, wordsForLevel, taskPrompt, mistakeDrillPrompt, todayLabel, memoryRule, UK_STYLE, type Student } from './prompts.ts';

const st = (over: Partial<Student> = {}): Student => ({
  level: 'B1', tutorName: 'Alex', tutorTone: 'friendly', explainLang: 'uk', strictness: 'important', voice: 'Puck', workFocus: false,
  weak: [{ type: 'articles', count: 5, examples: ['"I have car" → "I have a car"'] }], words: ['commute', 'reliable', 'afford'], lastFocus: null,
  about: { name: '', pronoun: 'they', nativeLang: 'Ukrainian', otherLangs: '', location: '', age: '', occupation: '', family: '', interests: '', goals: [], avoid: '', notes: '' },
  memory: [], recent: [], history: [], focus: [], disputes: [], open: [], voicePauseMs: 1300, ...over,
});

Deno.test('thinkingConfig per model family', () => {
  assertEquals(thinkingConfig('gemini-2.5-flash', 'off'), { thinkingBudget: 0 });
  assertEquals(thinkingConfig('gemini-2.5-pro', 'off'), { thinkingBudget: 128 });
  assertEquals(thinkingConfig('gemini-flash-latest', 'low'), { thinkingLevel: 'low' });
  assertEquals(thinkingConfig('gemini-pro-latest', 'medium'), { thinkingLevel: 'high' });
  assertEquals(thinkingConfig('gemini-flash-lite-latest', 'off'), { thinkingLevel: 'minimal' });
  assertEquals(thinkingConfig('gemini-flash-latest'), null);
});

Deno.test('readMemory: newest first, capped, tolerant', () => {
  const facts = Array.from({ length: 50 }, (_, i) => ({ id: String(i), text: `fact ${i}`, at: `2026-10-${String(1 + (i % 27)).padStart(2, '0')}` }));
  const m = readMemory({ facts: [...facts, { text: '' }, null, 'plain string', { text: 'x'.repeat(300) }] });
  assertEquals(m.length, 40);
  assert(m.every(t => t.length <= 120));
  assertEquals(readMemory(undefined), []);
  assertEquals(readMemory({ facts: 'bad' }), []);
});

Deno.test('sessionFocus: recommended > rotation weak/words; modes', () => {
  assertEquals(sessionFocus(st({ lastFocus: 'Past Simple у розповідях' }))?.kind, 'recommended');
  assertEquals(sessionFocus(st(), 'chat', 0)?.kind, 'weak');
  assertEquals(sessionFocus(st(), 'chat', 1)?.kind, 'words');
  assertEquals(sessionFocus(st({ weak: [], words: [] })), null);
  assertEquals(sessionFocus(st(), 'explain'), null);
  assertEquals(sessionFocus(st(), 'scenario')?.kind, 'scenario');
});

Deno.test('prompts include memory, focus, language rules; voice has no FIX', () => {
  const s = st({ memory: ['Has a daughter, Mia (7)'], recent: ['"I go" → "I went"'], lastFocus: 'Past Simple' });
  const p = modePrompt('chat', s, {});
  assert(p.includes('WHAT YOU REMEMBER ABOUT THE STUDENT'));
  assert(p.includes('Has a daughter, Mia (7)'));
  assert(p.includes("TODAY'S FOCUS"));
  assert(p.includes('RECENT MISTAKES'));
  assert(p.includes('---FIX---'));
  assert(p.includes('Never write Russian'));
  const v = modePrompt('chat', s, { voice: true });
  assert(!v.includes('---FIX---'));
  assert(!basePrompt(st()).includes('WHAT YOU REMEMBER'));
  assert(metaPrompt(s, 'chat', null, { kind: 'weak', text: 'articles' }).includes('plan:'));
  assert(!metaPrompt(s, 'chat').includes('plan:'));
  const a1 = modePrompt('chat', st({ level: 'A1' }), {});
  assert(a1.includes('Ukrainian hint'));
});

Deno.test('A0: beginner lesson in Ukrainian, short English chunks; A1 unchanged', () => {
  const a0 = modePrompt('chat', st({ level: 'A0' }), {});
  assert(a0.includes('BEGINNER LESSON') && a0.includes('Повторіть за мною') && a0.includes('simple Ukrainian'));
  assert(!a0.includes('MODE: FREE CONVERSATION') && !a0.includes('The lesson is in English'));
  const v = modePrompt('chat', st({ level: 'A0' }), { voice: true });
  assert(v.includes('BEGINNER VOICE') && v.includes('«Привіт! Hello!»'));
  assert(fixFree(modePrompt('chat', st({ level: 'A1' }), {})));
  assert(!modePrompt('chat', st({ level: 'A1' }), {}).includes('BEGINNER'));
  assert(taskPrompt(st({ level: 'A0' })).includes('ABSOLUTE BEGINNER') && !taskPrompt(st()).includes('ABSOLUTE BEGINNER'));
  assert(mistakeDrillPrompt(st({ level: 'A0' }), '0. "x" → "y"', 5).includes('ABSOLUTE BEGINNER'));
});
const fixFree = (p: string) => p.includes('MODE: FREE CONVERSATION') && p.includes('The lesson is in English');

// ---------- виклики Gemini з підміненим fetch ----------
function withFetch(handler: (url: string, body: any) => Response, fn: () => Promise<void>) {
  return async () => {
    const orig = globalThis.fetch;
    Deno.env.set('GEMINI_API_KEY', 'test');
    globalThis.fetch = ((url: string, init: RequestInit) => Promise.resolve(handler(String(url), JSON.parse(String(init.body))))) as typeof fetch;
    try { await fn(); } finally { globalThis.fetch = orig; }
  };
}
const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }, { text }] } }] }), { status: 200 });

Deno.test('generate: 400 on thinkingConfig → retry same model without it', withFetch((url, body) => {
  if (body.generationConfig.thinkingConfig) return new Response(JSON.stringify({ error: { message: 'Unknown name "thinkingLevel"' } }), { status: 400 });
  return ok('hi');
}, async () => {
  assertEquals(await generate(['gemini-x-flash'], { contents: [], thinking: 'low' }), 'hi');
}));

Deno.test('generate: 429 → next model', withFetch((url) => (url.includes('/a:') ? new Response('{}', { status: 429 }) : ok('from b')), async () => {
  assertEquals(await generate(['a', 'b'], { contents: [] }), 'from b');
}));

Deno.test('streamText: yields text without thoughts; all models fail → error', withFetch((url) => {
  if (url.includes('bad')) return new Response('{}', { status: 503 });
  const sse = ['data: {"candidates":[{"content":{"parts":[{"text":"x","thought":true}]}}]}', 'data: {"candidates":[{"content":{"parts":[{"text":"Hel"}]}}]}', 'data: {"candidates":[{"content":{"parts":[{"text":"lo"}]}}]}', ''].join('\n\n');
  return new Response(sse, { status: 200 });
}, async () => {
  const it = await streamText(['good'], { contents: [] });
  let out = '';
  for await (const t of it) out += t;
  assertEquals(out, 'Hello');
  await assertRejects(() => streamText(['bad'], { contents: [] }));
}));

Deno.test('generate: 400 not about thinking → next model, model keeps thinking', withFetch((url, body) => {
  if (url.includes('/m1:')) return new Response(JSON.stringify({ error: { message: 'Invalid JSON payload: responseSchema' } }), { status: 400 });
  return ok(body.generationConfig.thinkingConfig ? 'm2 thinks' : 'm2 plain');
}, async () => {
  assertEquals(await generate(['m1', 'm2'], { contents: [], thinking: 'low' }), 'm2 thinks');
  assert(thinkingConfig('m1', 'low'), 'm1 must not be marked as no-thinking');
}));

Deno.test('metaPrompt: plan only on the first message (false / Focus / null)', () => {
  assert(!/- plan:/.test(metaPrompt(st(), 'chat', null, false)));
  assert(!/- plan:/.test(metaPrompt(st(), 'chat', null)));
  assert(/- plan:/.test(metaPrompt(st(), 'chat', null, null)));
  assert(/- plan:.*commute/s.test(metaPrompt(st(), 'chat', null, sessionFocus(st({ weak: [] }), 'chat'))));
});

Deno.test('candidateText: MAX_TOKENS → truncated, empty → empty', () => {
  let code = '';
  try { candidateText({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'Here is your first' }] } }] }); } catch (e) { code = (e as { code: string }).code; }
  assertEquals(code, 'truncated');
  try { candidateText({ candidates: [{ finishReason: 'STOP', content: { parts: [] } }] }); } catch (e) { code = (e as { code: string }).code; }
  assertEquals(code, 'empty');
});

const trunc = (text: string) => new Response(JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text }] } }] }), { status: 200 });

Deno.test('generate: truncated with thinking → same model retried without thinking', withFetch((_url, body) =>
  (body.generationConfig.thinkingConfig?.thinkingLevel === 'low' ? trunc('Here is') : ok('Full answer.')), async () => {
  assertEquals(await generate(['gemini-x-flash'], { contents: [], thinking: 'low' }), 'Full answer.');
}));

Deno.test('generate: truncated everywhere → empty (code known to the client)', withFetch(() => trunc('cut'), async () => {
  const e = await assertRejects(() => generate(['m1', 'm2'], { contents: [] }));
  assertEquals((e as { code: string }).code, 'empty');
}));

Deno.test('429 model is cooled down and tried last next time', withFetch((url) => (url.includes('/cool-a:') ? new Response('{}', { status: 429 }) : ok(url.includes('/cool-b:') ? 'b' : 'a')), async () => {
  assertEquals(await generate(['cool-a', 'cool-b'], { contents: [] }), 'b');
  assert(isCooled('cool-a'));
  assertEquals(await generate(['cool-a', 'cool-b'], { contents: [] }), 'b');
}));

Deno.test('streamText exposes finishReason', withFetch(() => new Response('data: {"candidates":[{"content":{"parts":[{"text":"Hi"}]},"finishReason":"MAX_TOKENS"}]}\n\n', { status: 200 }), async () => {
  const it = await streamText(['s-model'], { contents: [] });
  let out = ''; for await (const t of it) out += t;
  assertEquals(out, 'Hi');
  assertEquals(it.info.finishReason, 'MAX_TOKENS');
}));

Deno.test('wordsForLevel: deck level, work decks, own cards', () => {
  const cards = [{ en: 'idiom', deck_id: 'idioms-c1' }, { en: 'steep', deck_id: 'weather-nature' }, { en: 'tolerance', deck_id: 'cnc' }, { en: 'my word', deck_id: 'my' }, { en: 'chat', deck_id: 'smalltalk' }];
  assertEquals(wordsForLevel(cards, 'A2', false), ['steep', 'my word', 'chat']);
  assertEquals(wordsForLevel(cards, 'C1', true), ['idiom', 'steep', 'tolerance', 'my word', 'chat']);
  assertEquals(wordsForLevel([{ en: 'hello', deck_id: 'basics' }, { en: 'steep', deck_id: 'weather-nature' }], 'A0', false), ['hello']);
  assertEquals(wordsForLevel([{ en: 'chat', deck_id: 'smalltalk' }, { en: 'steep', deck_id: 'collocations' }], 'zz', false), ['chat']);
});

Deno.test('sessionFocus: drill names the type; no words focus at C1 or with app topic', () => {
  assertEquals(sessionFocus(st(), 'drill', 0, { drillType: 'prepositions' })?.text, 'prepositions');
  assert(!sessionFocus(st(), 'drill', 0, {})?.text.includes('['));
  assertEquals(sessionFocus(st({ level: 'C1', weak: [] }), 'chat', 1), null);
  assertEquals(sessionFocus(st({ weak: [] }), 'chat', 1, { topic: 'Weekends' }), null);
});

Deno.test('prompt rules from eval: one question, one word, explain without FIX, UK grammar gender, absolute dates', () => {
  const p = modePrompt('chat', st({ memory: ['Has a beagle, Rocky'] }), {});
  assert(p.includes('exactly ONE question'));
  assert(p.includes('at most ONE of them per message'));
  assert(p.includes('at most ONE remembered item'));
  assert(p.includes("I've never seen"));
  assert(p.includes('Never invent rules'));
  const ex = modePrompt('explain', st(), {});
  assert(!ex.includes('---FIX---'));
  assert(ex.includes('No corrections block'));
  assert(UK_STYLE.includes('допоміжне дієслово') && UK_STYLE.includes('never nest brackets'));
  assert(memoryRule(st(), 3, '2026-10-27, Tuesday').includes('Today is 2026-10-27, Tuesday'));
  assert(/^\d{4}-\d{2}-\d{2}, \w+day$/.test(todayLabel()));
  assert(metaPrompt(st(), 'chat').includes('British English'));
});

Deno.test('readHistory: summaries → compact lines, skips empty and bad rows', () => {
  const h = readHistory([
    { mode: 'voice', updated_at: '2026-10-30T13:27:33Z', summary: { summary: 'Говорили про прогулянку.', mistakes: [{ wrong: 'I feeling tired', right: "I'm feeling tired" }, { wrong: '', right: 'x' }], next_focus: 'Past Simple' } },
    { mode: 'chat', updated_at: '2026-10-29', summary: null },
    { mode: 'chat', updated_at: '2026-10-28', summary: { summary: '', mistakes: [] } },
  ]);
  assertEquals(h.length, 1);
  assert(h[0].startsWith('2026-10-30 (voice): Говорили'));
  assert(h[0].includes(`"I feeling tired" → "I'm feeling tired"`));
  assert(h[0].includes('Recommended next: Past Simple'));
});

Deno.test('basePrompt: student leads, honest memory, history only when present', () => {
  const p = basePrompt(st({ history: ['2026-10-30: walk'] }));
  assert(p.includes('THE STUDENT LEADS'));
  assert(p.includes('PREVIOUS SESSIONS'));
  assert(!basePrompt(st()).includes('PREVIOUS SESSIONS'));
});

Deno.test('retryAfterMs: daily quota waits until reset, per-minute ~1 min', () => {
  const day = { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }, { retryDelay: '37375s' }] } };
  assertEquals(retryAfterMs(day), 37375_000);
  const minute = { error: { details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { retryDelay: '12s' }] } };
  assertEquals(retryAfterMs(minute), 30_000);
  assertEquals(retryAfterMs(null), 30_000);
});

Deno.test('latinName: official Ukrainian transliteration', () => {
  assertEquals(latinName('Тарас'), 'Taras');
  assertEquals(latinName('Олена'), 'Olena');
  assertEquals(latinName('Юрій'), 'Yurii');
  assertEquals(latinName('Євген'), 'Yevhen');
  assertEquals(latinName('Oliver'), 'Oliver');
});

Deno.test('readFocus + focusBlock: up to 3 known rules with the student examples', () => {
  const ms = [{ wrong: 'I feeling', right: "I'm feeling", rule: 'be-auxiliary' }, { wrong: 'depend of', right: 'depend on', rule: 'prep-dependent' }];
  const f = readFocus({ rules: ['be-auxiliary', 'nope', 'prep-dependent', 'other', 'articles-a'] }, ms);
  assertEquals(f.map(x => x.rule), ['be-auxiliary', 'prep-dependent']);
  const now = new Date('2026-11-02T10:00:00Z');
  assertEquals(isoWeek(now), '2026-W45');
  assertEquals(isoWeek(new Date('2026-11-08T20:00:00Z')), '2026-W45');
  assertEquals(isoWeek(new Date('2027-01-01T10:00:00Z')), '2026-W53');
  assertEquals(readFocus({ week: '2026-W44', rules: ['be-auxiliary'] }, ms, now), []);
  assertEquals(readFocus({ week: '2026-W45', rules: ['be-auxiliary'] }, ms, now).length, 1);
  assert(basePrompt(st({ focus: f })).includes("THIS WEEK'S RULES"));
  assert(!basePrompt(st()).includes("THIS WEEK'S RULES"));
});

Deno.test('wav: позначка AI (LIST/INFO) і коректні розміри', async () => {
  const { wav } = await import('./gemini.ts');
  const pcm = new Uint8Array(1000);
  const w = wav(pcm, 24000);
  const v = new DataView(w.buffer);
  const tag = (o: number) => String.fromCharCode(...w.subarray(o, o + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ' || tag(36) !== 'LIST') throw new Error('layout');
  if (v.getUint32(4, true) !== w.length - 8) throw new Error('riff size');
  const listSize = v.getUint32(40, true);
  const dataAt = 44 + listSize;
  if (tag(dataAt) !== 'data' || v.getUint32(dataAt + 4, true) !== 1000 || w.length !== dataAt + 8 + 1000) throw new Error('data');
  if (!new TextDecoder().decode(w).includes('AI-generated')) throw new Error('note');
  if (wav(pcm, 24000, 1, 16, null).length !== 1044) throw new Error('plain');
});
