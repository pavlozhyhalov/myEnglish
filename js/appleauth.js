// Вхід через Apple (2026-12-18, власник: «Давай додамо спрощену реєстрацію через Гугл чи епл»).
// Лише в застосунку iPhone: системне вікно Apple (native/ios/App/App/SpeakavoAppleSignIn.swift) → Apple id_token →
// Supabase signInWithIdToken (provider apple, nonce). Новий акаунт дописує дату народження й згоди (#/auth/finish) —
// до цього навчання не починається (js/terms.js веде туди ж). Реєстрацію через Apple сервер рахує реєстрацією в застосунку
// (перемикач signup_app, міграція 0071). authorizationCode — лише для відкликання токена Apple при видаленні акаунта (5.1.1(v)).
import { getSupa, user } from './supa.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import * as store from './store.js';

const plugin = () => globalThis.Capacitor?.isNativePlatform?.() ? globalThis.Capacitor?.Plugins?.SpeakavoAppleSignIn : null;
/** Кнопка «Продовжити з Apple» — лише в застосунку зі збіркою, що має модуль (старі збірки — без кнопки) */
export const appleAvailable = () => !!plugin();

// Чи ввімкнено Apple у Supabase (Authentication → Providers): поки ні — кнопку не показуємо, щоб учень не бачив помилки
let enabledCache = null;
export async function appleEnabled() {
  if (!plugin()) return false;
  if (enabledCache && Date.now() - enabledCache.at < 600e3) return enabledCache.on;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const on = r.ok ? (await r.json())?.external?.apple === true : (enabledCache?.on ?? false);
    enabledCache = { at: Date.now(), on };
    return on;
  } catch { return enabledCache?.on ?? false; }
}

const NAME = 'me:apple-name';   // ім'я з Apple приходить лише вперше — до форми «Ще один крок»
export const appleName = () => { try { return sessionStorage.getItem(NAME) || ''; } catch { return ''; } };

async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function rawNonce() {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Системне вікно Apple. Повертає { idToken, nonce, code, givenName } або кидає Error('cancelled') */
export async function appleCredential() {
  const p = plugin();
  if (!p) throw new Error('Apple sign-in unavailable');
  const nonce = rawNonce();
  try {
    const r = await p.signIn({ nonce: await sha256hex(nonce) });
    return { idToken: r.idToken, nonce, code: r.authorizationCode || '', givenName: r.givenName || '' };
  } catch (e) {
    if (e?.code === 'cancelled' || /cancel/i.test(String(e?.message))) throw new Error('cancelled');
    throw e;
  }
}

let lastCode = '';
/** Код останнього входу через Apple (діє 5 хв) — для відкликання токена, якщо новий акаунт одразу видаляють */
export const lastAppleCode = () => lastCode;
function tokenEmail(jwt) {
  try { return JSON.parse(atob(String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch { return ''; }
}

/** Вхід або новий акаунт через Apple. Повертає { isNew } — isNew: у профілі ще немає згоди з Умовами (треба #/auth/finish) */
export async function appleSignIn() {
  const cred = await appleCredential();
  const c = await getSupa();
  const { error } = await c.auth.signInWithIdToken({ provider: 'apple', token: cred.idToken, nonce: cred.nonce });
  if (error) {
    // тригер реєстрації ховає причину («Database error saving new user») — реєстрацію закрито чи денний ліміт
    if (/database error/i.test(String(error.message))) {
      const email = tokenEmail(cred.idToken);
      let open = null;
      try { ({ data: open } = await c.rpc('signup_allowed_app', { p_email: email })); } catch { /* */ }
      if (open === false) throw new Error('Signups are closed');
    }
    throw error;
  }
  lastCode = cred.code;
  if (cred.givenName) { try { sessionStorage.setItem(NAME, cred.givenName.slice(0, 40)); } catch { /* */ } }
  await store.sync().catch(() => {});
  return { isNew: !store.prof().terms };
}

/** Акаунт входить через Apple (видалення — підтвердженням Apple, не паролем; токен Apple відкликається) */
export function usesApple(u = user()) {
  const ps = u?.app_metadata?.providers || (u?.app_metadata?.provider ? [u.app_metadata.provider] : []);
  return ps.includes('apple');
}
/** Лише Apple, без пароля — такому акаунту не показуємо «Змінити пароль» */
export function appleOnly(u = user()) {
  const ps = u?.app_metadata?.providers || [];
  return usesApple(u) && !ps.includes('email');
}
