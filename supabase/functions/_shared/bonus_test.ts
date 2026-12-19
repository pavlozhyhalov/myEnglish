import { assertEquals } from 'jsr:@std/assert@1';
import { withBonus } from './config.ts';

const now = Date.parse('2026-12-19T12:00:00Z');
const later = '2026-12-26T12:00:00Z', past = '2026-12-18T12:00:00Z';

Deno.test('бонус від друга піднімає free/trial/plus до premium', () => {
  assertEquals(withBonus('free', later, now), 'premium');
  assertEquals(withBonus('trial', later, now), 'premium');
  assertEquals(withBonus('plus', later, now), 'premium');
});
Deno.test('бонус не чіпає premium і max, прострочений — не діє', () => {
  assertEquals(withBonus('max', later, now), 'max');
  assertEquals(withBonus('premium', later, now), 'premium');
  assertEquals(withBonus('free', past, now), 'free');
  assertEquals(withBonus('free', null, now), 'free');
});
