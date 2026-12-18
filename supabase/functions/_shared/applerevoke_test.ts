import { assertEquals } from 'jsr:@std/assert';
import { clientSecret, revokeAppleByCode } from './applerevoke.ts';

async function setKey() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey));
  Deno.env.set('APPLE_SIWA_KEY_P8', `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der))}\n-----END PRIVATE KEY-----`);
  Deno.env.set('APPLE_SIWA_KEY_ID', 'KEY123');
  Deno.env.set('APPLE_TEAM_ID', 'TEAM123');
  return k.publicKey;
}

Deno.test('applerevoke: без ключа — skipped, без коду — skipped', async () => {
  Deno.env.delete('APPLE_SIWA_KEY_P8');
  assertEquals(await revokeAppleByCode('c0de.valid-1234'), 'skipped');
  assertEquals(await revokeAppleByCode(''), 'skipped');
});

Deno.test('applerevoke: client_secret — ES256 з правильними полями й підписом', async () => {
  const pub = await setKey();
  const jwt = await clientSecret(1_700_000_000);
  const [h, c, s] = jwt.split('.');
  const dec = (x: string) => JSON.parse(atob(x.replace(/-/g, '+').replace(/_/g, '/')));
  assertEquals(dec(h), { alg: 'ES256', kid: 'KEY123' });
  const cl = dec(c);
  assertEquals([cl.iss, cl.sub, cl.aud, cl.exp - cl.iat], ['TEAM123', 'com.speakavo.app', 'https://appleid.apple.com', 300]);
  const sig = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '=='.slice((s.length * 3) % 4 ? 0 : 2)), ch => ch.charCodeAt(0));
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig.slice(0, 64), new TextEncoder().encode(`${h}.${c}`));
  assertEquals(ok, true);
});

Deno.test('applerevoke: обмін коду й відкликання refresh_token', async () => {
  await setKey();
  const calls: string[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push(`${url.split('/').pop()}:${new URLSearchParams(String(init.body)).get(url.endsWith('token') ? 'grant_type' : 'token_type_hint')}`);
    return url.endsWith('/token') ? new Response(JSON.stringify({ refresh_token: 'r1', access_token: 'a1' })) : new Response('', { status: 200 });
  }) as unknown as typeof fetch;
  assertEquals(await revokeAppleByCode('c0de.valid-1234', f), 'revoked');
  assertEquals(calls, ['token:authorization_code', 'revoke:refresh_token']);
  const bad = (async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as unknown as typeof fetch;
  assertEquals(await revokeAppleByCode('c0de.valid-1234', bad), 'failed');
});
