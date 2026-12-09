// Функції лише для Premium і Max (власник 2026-12-09: «Давай зробимо як кажеш» — Plus без місячного звіту й PDF, AI-аналізу
// й іспиту рівня; решта однакова). Перевірка рівня — js/freeze.js hasPremiumFeature; сервер теж відмовляє (код premium_feature).
import { h } from './dom.js';
import { txResult, txPrimary, txRow } from './tiles.js';
import { hasPremiumFeature } from '../freeze.js';

/** Сторінка-функція: замість неї — картка «у Premium». true — замкнено (сторінка далі не малюється) */
export function premiumGate(view, { icon, title }) {
  if (hasPremiumFeature()) return false;
  view.replaceChildren(h('div.stack-lg',
    txResult({ icon, tone: 'accent', label: 'Premium', title, sub: 'Доступно в Premium і Max' }),
    txPrimary({ icon: 'star', label: 'Перейти на Premium', sub: 'Більше розмов, звіт, аналіз та іспит рівня', href: '#/premium' })));
  return true;
}
/** Рядок-заміна для кнопки функції: та сама назва з пілюлею «Premium» → екран підписки */
export const premiumRow = (icon, label) => txRow({ icon, label, sub: 'Доступно в Premium і Max', pill: { text: 'Premium', tone: 'accent' }, href: '#/premium' });
