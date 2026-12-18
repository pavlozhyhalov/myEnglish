// Відкликання входу через Apple при видаленні акаунта (2026-12-18, App Store 5.1.1(v): застосунок з Sign in with Apple
// має відкликати токени користувача через REST API Apple). Клієнт (js/appleauth.js) передає свіжий authorizationCode
// (діє 5 хв, одноразовий) → обмін на refresh_token (POST /auth/token) → POST /auth/revoke. Токенів не зберігаємо.
// Секрети: APPLE_SIWA_KEY_P8 (вміст .p8 ключа з Apple Developer → Keys, служба «Sign in with Apple»), APPLE_SIWA_KEY_ID,
// APPLE_TEAM_ID (або APNS_TEAM_ID), опційно APPLE_CLIENT_ID (bundle id, типово com.speakavo.app).
// Без секретів чи при збої — лише запис у журнал: видалення акаунта не блокується (дані все одно видаляються).
const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const AUTH = 'https://appleid.apple.com/auth';

const env = (k: string) => Deno.env.get(k) || '';
const teamId = () => env('APPLE_TEAM_ID') || env('APNS_TEAM_ID');
const clientId = () => env('APPLE_CLIENT_ID') || 'com.speakavo.app';
export const appleRevokeConfigured = () => !!(env('APPLE_SIWA_KEY_P8') && env('APPLE_SIWA_KEY_ID') && teamId());

/** client_secret для appleid.apple.com — JWT ES256, дійсний 5 хв */
export async function clientSecret(now = Math.floor(Date.now() / 1000)) {
  const pem = env('APPLE_SIWA_KEY_P8').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'ES256', kid: env('APPLE_SIWA_KEY_ID') })));
  const claims = b64u(enc.encode(JSON.stringify({ iss: teamId(), iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: clientId() })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${claims}`));
  return `${head}.${claims}.${b64u(sig)}`;
}

type Fetch = typeof fetch;
/** Відкликати доступ застосунку до Apple ID за authorizationCode. Повертає 'revoked' | 'skipped' | 'failed' */
export async function revokeAppleByCode(code: string, f: Fetch = fetch): Promise<'revoked' | 'skipped' | 'failed'> {
  if (!code || !/^[\w.-]{10,1000}$/.test(code)) return 'skipped';
  if (!appleRevokeConfigured()) { console.warn('apple revoke: no SIWA key configured'); return 'skipped'; }
  try {
    const secret = await clientSecret();
    const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
    const hdr = { 'Content-Type': 'application/x-www-form-urlencoded' };
    const t = await f(`${AUTH}/token`, { method: 'POST', headers: hdr,
      body: form({ client_id: clientId(), client_secret: secret, code, grant_type: 'authorization_code' }) });
    const tj = await t.json().catch(() => ({})) as { refresh_token?: string; access_token?: string; error?: string };
    const token = tj.refresh_token || tj.access_token;
    if (!t.ok || !token) { console.error('apple token', t.status, tj.error || ''); return 'failed'; }
    const r = await f(`${AUTH}/revoke`, { method: 'POST', headers: hdr,
      body: form({ client_id: clientId(), client_secret: secret, token, token_type_hint: tj.refresh_token ? 'refresh_token' : 'access_token' }) });
    if (!r.ok) { console.error('apple revoke', r.status); return 'failed'; }
    return 'revoked';
  } catch (e) {
    console.error('apple revoke', (e as Error).message);
    return 'failed';
  }
}
