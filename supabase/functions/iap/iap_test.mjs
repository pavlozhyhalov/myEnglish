// Тести покупок без Apple: власний тестовий ланцюг сертифікатів (openssl) з тими самими розширеннями, що в Apple,
// підписані ним JWS і база в пам'яті. Запуск: node --experimental-strip-types supabase/functions/iap/iap_test.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, createPrivateKey, sign } from 'node:crypto';
import assert from 'node:assert/strict';

globalThis.Deno = { env: { get: () => undefined } };   // _shared/config.ts читає секрети при завантаженні
const { verifyAppleJws, verifyChain } = await import('./apple.ts');
const { verifyPurchase, handleNotification, subStatus, warsawMonth, IapError } = await import('./service.ts');
const { planOfRow } = await import('../_shared/config.ts');

// ---------- тестовий ланцюг ----------
const dir = mkdtempSync(join(tmpdir(), 'iap-'));
const ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
const ext = (name, body) => writeFileSync(join(dir, name), body);
ext('root.ext', 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n');
ext('mid.ext', 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n1.2.840.113635.100.6.2.1=ASN1:NULL\n');
ext('leaf.ext', 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n1.2.840.113635.100.6.11.1=ASN1:NULL\n');
ext('plain.ext', 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n');
function ca(name, curve, issuer, extFile, days = 3650) {
  ssl('ecparam', '-name', curve, '-genkey', '-noout', '-out', `${name}.key`);
  ssl('req', '-new', '-key', `${name}.key`, '-subj', `/CN=Test ${name}/O=Speakavo Test`, '-out', `${name}.csr`);
  if (!issuer) ssl('x509', '-req', '-in', `${name}.csr`, '-signkey', `${name}.key`, '-sha384', '-days', String(days), '-extfile', extFile, '-out', `${name}.pem`);
  else ssl('x509', '-req', '-in', `${name}.csr`, '-CA', `${issuer}.pem`, '-CAkey', `${issuer}.key`, '-CAcreateserial', curve === 'prime256v1' ? '-sha256' : '-sha384', '-days', String(days), '-extfile', extFile, '-out', `${name}.pem`);
  const der = ssl('x509', '-in', `${name}.pem`, '-outform', 'der');
  return { der, b64: der.toString('base64'), key: createPrivateKey(readFileSync(join(dir, `${name}.key`))) };
}
const root = ca('root', 'secp384r1', null, 'root.ext');
const mid = ca('mid', 'secp384r1', 'root', 'mid.ext');
const leaf = ca('leaf', 'prime256v1', 'mid', 'leaf.ext');
const plain = ca('plain', 'prime256v1', 'mid', 'plain.ext');       // лист без OID Apple
const root2 = ca('root2', 'secp384r1', null, 'root.ext');
const mid2 = ca('mid2', 'secp384r1', 'root2', 'mid.ext');           // проміжний з іншого кореня
const leaf2 = ca('leaf2', 'prime256v1', 'mid2', 'leaf.ext');
rmSync(dir, { recursive: true, force: true });
const ROOT = createHash('sha256').update(root.der).digest('hex');

const b64u = (b) => Buffer.from(b).toString('base64url');
function jws(payload, { chain = [leaf, mid, root], key = leaf.key, alg = 'ES256' } = {}) {
  const h = b64u(JSON.stringify({ alg, x5c: chain.map(c => c.b64) }));
  const p = b64u(JSON.stringify(payload));
  const s = sign('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' });
  return `${h}.${p}.${b64u(s)}`;
}
const O = { rootSha256: ROOT, allowSandbox: true };
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const rejects = async (p, code) => { await assert.rejects(p, e => (code ? e.code === code || e.message === code : true)); };

// ---------- JWS ----------
const NOW = Date.now();
await test('правильний JWS → вміст', async () => {
  const r = await verifyAppleJws(jws({ a: 1, signedDate: NOW }), { rootSha256: ROOT });
  assert.equal(r.a, 1);
});
await test('справжній корінь Apple за замовчуванням — тестовий ланцюг відхилено', () => rejects(verifyAppleJws(jws({ signedDate: NOW })), 'root'));
await test('змінений вміст → підпис не сходиться', async () => {
  const [h, , s] = jws({ a: 1, signedDate: NOW }).split('.');
  await rejects(verifyAppleJws(`${h}.${b64u(JSON.stringify({ a: 2, signedDate: NOW }))}.${s}`, { rootSha256: ROOT }), 'sig');
});
await test('чужий ключ підпису', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { key: plain.key }), { rootSha256: ROOT }), 'sig'));
await test('лист без OID Apple', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { chain: [plain, mid, root], key: plain.key }), { rootSha256: ROOT }), 'leaf_oid'));
await test('проміжний з іншого кореня', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { chain: [leaf2, mid2, root], key: leaf2.key }), { rootSha256: ROOT }), 'chain_name'));
await test('лист у місці проміжного', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { chain: [leaf, leaf, root] }), { rootSha256: ROOT })));
await test('alg none / HS256', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { alg: 'HS256' }), { rootSha256: ROOT }), 'alg'));
await test('2 сертифікати замість 3', () => rejects(verifyAppleJws(jws({ signedDate: NOW }, { chain: [leaf, root] }), { rootSha256: ROOT }), 'x5c'));
await test('сміття', async () => { for (const x of [null, 1, '', 'a.b', 'a.b.c', 'x'.repeat(70000)]) await rejects(verifyAppleJws(x, { rootSha256: ROOT })); });
await test('сертифікат ще не чинний на signedDate', () => rejects(verifyAppleJws(jws({ signedDate: NOW - 400 * 864e5 }), { rootSha256: ROOT }), 'expired_cert'));


// ---------- справжній ланцюг Apple (публічні сертифікати з тестів офіційної бібліотеки apple/app-store-server-library, жовтень 2025) ----------
const REAL = ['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'].map(x => new Uint8Array(Buffer.from(x, 'base64')));
await test('справжній ланцюг Apple: корінь G3 за відбитком, підписи й OID сходяться', async () => {
  const k = await verifyChain(REAL, 1761962975000);
  assert.equal(k.algorithm.namedCurve, 'P-256');
});
await test('справжній ланцюг Apple: переставлені сертифікати / пізня дата — відмова', async () => {
  await rejects(verifyChain([REAL[1], REAL[0], REAL[2]], 1761962975000));
  await rejects(verifyChain(REAL, 2280946846000), 'expired_cert');
});

// ---------- база в пам'яті ----------
function memDb(seed = []) {
  const subs = new Map(seed.map(r => [r.user_id, { ...r }])), extra = new Map();
  let writes = 0;
  return {
    subs, extra, get writes() { return writes; },
    subByUser: async (u) => subs.get(u) || null,
    subByOtid: async (o) => [...subs.values()].find(r => r.original_transaction_id === o) || null,
    upsertSub: async (row) => { writes++; assert.ok(!('lifetime' in row)); subs.set(row.user_id, { lifetime: false, ...(subs.get(row.user_id) || {}), ...row }); },
    extraByTx: async (t) => extra.get(t) || null,
    insertExtra: async (row) => { writes++; if (!extra.has(row.transaction_id)) extra.set(row.transaction_id, { ...row }); },
    setExtraRevoked: async (t, at) => { writes++; extra.get(t).revoked_at = at; },
  };
}
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222';
const DAY = 864e5;
const tx = (o = {}) => ({ transactionId: '1001', originalTransactionId: '1000', bundleId: 'com.speakavo.app', productId: 'com.speakavo.app.premium.monthly',
  environment: 'Production', purchaseDate: NOW - DAY, expiresDate: NOW + 29 * DAY, signedDate: NOW, appAccountToken: U1, type: 'Auto-Renewable Subscription', ...o });

await test('verify: покупка Premium → active', async () => {
  const db = memDb();
  const r = await verifyPurchase(db, U1, jws(tx()), O);
  assert.equal(r.result, 'active');
  const s = db.subs.get(U1);
  assert.equal(s.product_id, 'com.speakavo.app.premium.monthly'); assert.equal(s.status, 'active'); assert.equal(s.original_transaction_id, '1000');
  assert.equal(planOfRow(s), 'premium');
});
await test('verify: поганий JWS → 400, без запису', async () => {
  const db = memDb();
  await rejects(verifyPurchase(db, U1, 'abc', O), 'bad_jws');
  await rejects(verifyPurchase(db, U1, jws(tx(), { chain: [plain, mid, root], key: plain.key }), O), 'bad_jws');
  assert.equal(db.writes, 0);
});
await test('verify: чужий appAccountToken → 403, без запису', async () => {
  const db = memDb();
  await assert.rejects(verifyPurchase(db, U2, jws(tx()), O), e => e instanceof IapError && e.status === 403);
  assert.equal(db.writes, 0);
});
await test('verify: інший пакет / Xcode / Sandbox вимкнено → 400', async () => {
  const db = memDb();
  await rejects(verifyPurchase(db, U1, jws(tx({ bundleId: 'com.other.app' })), O), 'bad_bundle');
  await rejects(verifyPurchase(db, U1, jws(tx({ environment: 'Xcode' })), O), 'bad_environment');
  await rejects(verifyPurchase(db, U1, jws(tx({ environment: 'Sandbox' })), { ...O, allowSandbox: false }), 'bad_environment');
  await rejects(verifyPurchase(db, U1, jws(tx({ productId: 'com.speakavo.app.gold.monthly' })), O), 'unknown_product');
  assert.equal(db.writes, 0);
});
await test('verify: транзакція іншого учня без токена → 409', async () => {
  const db = memDb([{ user_id: U2, product_id: 'com.speakavo.app.premium.monthly', original_transaction_id: '1000', status: 'active', expires_at: null }]);
  await assert.rejects(verifyPurchase(db, U1, jws(tx({ appAccountToken: undefined })), O), e => e.status === 409);
});
await test('пробний період → trial (малі сили), після нього — premium', async () => {
  const db = memDb();
  await verifyPurchase(db, U1, jws(tx({ offerType: 1, offerDiscountType: 'FREE_TRIAL', expiresDate: NOW + 7 * DAY })), O);
  assert.equal(db.subs.get(U1).trial, true); assert.equal(planOfRow(db.subs.get(U1)), 'trial');
  await verifyPurchase(db, U1, jws(tx({ transactionId: '1002', signedDate: NOW + 1, expiresDate: NOW + 37 * DAY })), O);
  assert.equal(db.subs.get(U1).trial, false); assert.equal(planOfRow(db.subs.get(U1)), 'premium');
});
await test('перший учень (founder_lifetime) купує Max → max; кінець Max → знову premium; рядок не губить lifetime', async () => {
  const db = memDb([{ user_id: U1, product_id: 'founder_lifetime', original_transaction_id: null, status: 'active', expires_at: null, lifetime: true }]);
  assert.equal(planOfRow(db.subs.get(U1)), 'premium');
  await verifyPurchase(db, U1, jws(tx({ productId: 'com.speakavo.app.max.monthly' })), O);
  assert.equal(planOfRow(db.subs.get(U1)), 'max'); assert.equal(db.subs.get(U1).lifetime, true);
  await verifyPurchase(db, U1, jws(tx({ productId: 'com.speakavo.app.max.monthly', signedDate: NOW + 5, expiresDate: NOW - 1 })), O);
  assert.equal(db.subs.get(U1).status, 'expired'); assert.equal(planOfRow(db.subs.get(U1)), 'premium');
  // перший учень у пробному Max і купив Plus — не нижче Premium
  assert.equal(planOfRow({ ...db.subs.get(U1), status: 'active', expires_at: null, trial: true }), 'premium');
  assert.equal(planOfRow({ ...db.subs.get(U1), status: 'active', expires_at: null, product_id: 'com.speakavo.app.plus.monthly' }), 'premium');
});
await test('старіші дані не перезаписують новіші', async () => {
  const db = memDb();
  await verifyPurchase(db, U1, jws(tx({ signedDate: NOW + 5000 })), O);
  const r = await verifyPurchase(db, U1, jws(tx({ signedDate: NOW + 1000, expiresDate: NOW - 1 })), O);
  assert.equal(r.result, 'stale'); assert.equal(db.subs.get(U1).status, 'active');
});
await test('перехід на вищий рівень: стара (isUpgraded) транзакція нічого не змінює', async () => {
  const db = memDb();
  await verifyPurchase(db, U1, jws(tx({ productId: 'com.speakavo.app.max.monthly' })), O);
  const r = await verifyPurchase(db, U1, jws(tx({ isUpgraded: true, revocationDate: NOW, signedDate: NOW + 9 })), O);
  assert.equal(r.result, 'upgraded'); assert.equal(planOfRow(db.subs.get(U1)), 'max');
});
await test('+30 хв: запис один раз, місяць покупки', async () => {
  const db = memDb();
  const t = tx({ transactionId: '5001', originalTransactionId: '5001', productId: 'com.speakavo.app.voice30', expiresDate: undefined, type: 'Consumable' });
  assert.equal((await verifyPurchase(db, U1, jws(t), O)).result, 'extra');
  await verifyPurchase(db, U1, jws(t), O);
  assert.equal(db.extra.size, 1);
  assert.equal(db.extra.get('5001').voice_minutes, 30); assert.equal(db.extra.get('5001').month, warsawMonth(t.purchaseDate));
  assert.equal(db.subs.size, 0);
});

// ---------- сповіщення ----------
const note = (type, t, extra = {}) => jws({ notificationType: type, signedDate: t.signedDate, ...extra,
  data: { bundleId: 'com.speakavo.app', environment: t.environment, signedTransactionInfo: jws(t), ...(extra.renewal ? { signedRenewalInfo: jws(extra.renewal) } : {}) } });
await test('сповіщення TEST → 200 без запису', async () => {
  const db = memDb();
  const r = await handleNotification(db, jws({ notificationType: 'TEST', signedDate: NOW, data: { bundleId: 'com.speakavo.app', environment: 'Production' } }), O);
  assert.equal(r, 'test'); assert.equal(db.writes, 0);
});
await test('сповіщення з підробленим підписом → 400 без запису', async () => {
  const db = memDb();
  await rejects(handleNotification(db, note('DID_RENEW', tx()).replace(/\.[^.]+$/, '.AAAA'), O), 'bad_jws');
  await rejects(handleNotification(db, jws({ notificationType: 'DID_RENEW', signedDate: NOW, data: { bundleId: 'com.speakavo.app', environment: 'Production', signedTransactionInfo: jws(tx(), { chain: [plain, mid, root], key: plain.key }) } }), O), 'bad_jws');
  assert.equal(db.writes, 0);
});
await test('DID_RENEW → active; DID_FAIL_TO_RENEW з пільговим періодом → grace; EXPIRED → expired; REFUND → refunded', async () => {
  const db = memDb();
  await handleNotification(db, note('SUBSCRIBED', tx()), O);
  assert.equal(db.subs.get(U1).status, 'active');
  const old = tx({ signedDate: NOW + 10, expiresDate: NOW - 1000 });
  await handleNotification(db, note('DID_FAIL_TO_RENEW', old, { subtype: 'GRACE_PERIOD', renewal: { originalTransactionId: '1000', gracePeriodExpiresDate: NOW + 3 * DAY, isInBillingRetryPeriod: true } }), O);
  assert.equal(db.subs.get(U1).status, 'grace'); assert.equal(planOfRow(db.subs.get(U1)), 'premium');
  await handleNotification(db, note('EXPIRED', tx({ signedDate: NOW + 20, expiresDate: NOW - 1000 })), O);
  assert.equal(db.subs.get(U1).status, 'expired'); assert.equal(planOfRow(db.subs.get(U1)), 'free');
  await handleNotification(db, note('REFUND', tx({ signedDate: NOW + 30, revocationDate: NOW })), O);
  assert.equal(db.subs.get(U1).status, 'refunded');
});
await test('сповіщення без appAccountToken — за originalTransactionId; невідомий — no_user', async () => {
  const db = memDb([{ user_id: U2, product_id: 'com.speakavo.app.plus.monthly', original_transaction_id: '1000', status: 'active', expires_at: new Date(NOW + DAY).toISOString() }]);
  await handleNotification(db, note('DID_RENEW', tx({ appAccountToken: undefined, productId: 'com.speakavo.app.premium.monthly' })), O);
  assert.equal(db.subs.get(U2).product_id, 'com.speakavo.app.premium.monthly');
  assert.equal(await handleNotification(memDb(), note('DID_RENEW', tx({ appAccountToken: undefined })), O), 'no_user');
});
await test('повернення коштів за +30 хв → хвилини знято', async () => {
  const db = memDb();
  const t = tx({ transactionId: '5001', originalTransactionId: '5001', productId: 'com.speakavo.app.voice30', expiresDate: undefined });
  await verifyPurchase(db, U1, jws(t), O);
  await handleNotification(db, note('REFUND', { ...t, revocationDate: NOW, signedDate: NOW + 5 }), O);
  assert.ok(db.extra.get('5001').revoked_at);
});
await test('subStatus і рівні', () => {
  assert.equal(subStatus(tx({ expiresDate: NOW + 1 }), null, '', NOW).status, 'active');
  assert.equal(subStatus(tx({ expiresDate: NOW - 1 }), { gracePeriodExpiresDate: NOW + 1 }, 'DID_FAIL_TO_RENEW', NOW).status, 'grace');
  assert.equal(subStatus(tx({ expiresDate: NOW + 1 }), null, 'REVOKE', NOW).status, 'revoked');
  assert.equal(planOfRow(null), 'free');
  assert.equal(planOfRow({ product_id: 'internal_premium', status: 'active', expires_at: null, lifetime: true }), 'premium');
  assert.equal(planOfRow({ product_id: 'com.speakavo.app.plus.monthly', status: 'active', expires_at: null }), 'plus');
  assert.equal(planOfRow({ product_id: 'com.speakavo.app.max.yearly', status: 'active', expires_at: null, trial: true }), 'trial');
  assert.equal(planOfRow({ product_id: 'com.speakavo.app.max.yearly', status: 'expired', expires_at: null }), 'free');
});
console.log(`\n${n} тестів пройдено`);
