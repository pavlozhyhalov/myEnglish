// Логіка покупок App Store без Deno й мережі (тести — iap_test.mjs у Node): перевірена транзакція → рядок subscriptions / ai_extra.
// Довіряємо лише даним із перевіреного JWS Apple (apple.ts): продукт, термін, пробний період, повернення — ніколи не з клієнта.
import { verifyAppleJws, AppleJwsError, type JwsOptions } from './apple.ts';
import { BUNDLE_ID, SUB_PRODUCTS, EXTRA_PRODUCTS } from '../_shared/config.ts';

export class IapError extends Error {
  status: number; code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}

/** Транзакція Apple (JWSTransactionDecodedPayload) — потрібні поля */
export type Tx = {
  transactionId: string; originalTransactionId: string; bundleId: string; productId: string; environment: string;
  purchaseDate?: number; expiresDate?: number; signedDate?: number; appAccountToken?: string;
  revocationDate?: number; revocationReason?: number; isUpgraded?: boolean; offerType?: number; offerDiscountType?: string; type?: string;
};
/** JWSRenewalInfoDecodedPayload */
export type Renewal = { originalTransactionId?: string; gracePeriodExpiresDate?: number; isInBillingRetryPeriod?: boolean; autoRenewStatus?: number; signedDate?: number; environment?: string };
export type SubRow = {
  user_id: string; product_id: string; original_transaction_id: string | null; status: string; expires_at: string | null;
  environment: string | null; trial?: boolean; lifetime?: boolean; signed_at?: string | null; app_account_token?: string | null; updated_at?: string;
};
export type ExtraRow = { transaction_id: string; user_id: string; product_id: string; month: string; voice_minutes: number; environment: string; revoked_at: string | null };

/** Доступ до бази (index.ts — службовий ключ Supabase; тести — у пам'яті). upsertSub НЕ передає lifetime — пожиттєве лишається як є */
export interface Db {
  subByUser(uid: string): Promise<SubRow | null>;
  subByOtid(otid: string): Promise<SubRow | null>;
  upsertSub(row: Omit<SubRow, 'lifetime'>): Promise<void>;
  extraByTx(txid: string): Promise<ExtraRow | null>;
  insertExtra(row: ExtraRow): Promise<void>;          // повтор тієї самої транзакції — без змін
  setExtraRevoked(txid: string, at: string | null): Promise<void>;
}
export type Opts = JwsOptions & { allowSandbox: boolean; now?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = (ms: number | undefined | null) => (typeof ms === 'number' && ms > 0 ? new Date(ms).toISOString() : null);

async function verified<T>(jws: unknown, o: Opts): Promise<T> {
  try { return await verifyAppleJws<T>(jws, o); } catch (e) {
    if (e instanceof AppleJwsError) throw new IapError(400, 'bad_jws');
    throw e;
  }
}
function checkApp(bundleId: unknown, env: unknown, o: Opts) {
  if (bundleId !== BUNDLE_ID) throw new IapError(400, 'bad_bundle');
  if (env === 'Production') return;
  if (env === 'Sandbox' && o.allowSandbox) return;
  throw new IapError(400, 'bad_environment');
}
/** Місяць покупки в часовому поясі обліку AI (Europe/Warsaw) → 'YYYY-MM-01' */
export function warsawMonth(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(ms)).slice(0, 8) + '01';
}
/** Безкоштовний пробний період: вступна пропозиція (offerType 1) з типом FREE_TRIAL (старі версії не мають offerDiscountType) */
export const isTrial = (tx: Tx) => tx.offerType === 1 && (!tx.offerDiscountType || tx.offerDiscountType === 'FREE_TRIAL');

/** Стан підписки з транзакції (і, якщо є, renewalInfo): повернення → refunded/revoked; ще не скінчилась → active;
 *  пільговий період оплати (Billing Grace Period) → grace до gracePeriodExpiresDate; інакше expired */
export function subStatus(tx: Tx, renewal: Renewal | null, type: string, now: number): { status: string; expires: number | null } {
  const exp = typeof tx.expiresDate === 'number' ? tx.expiresDate : null;
  if (type === 'REVOKE') return { status: 'revoked', expires: exp };
  if (tx.revocationDate || type === 'REFUND') return { status: 'refunded', expires: exp };
  if (exp && exp > now) return { status: 'active', expires: exp };
  const g = renewal?.gracePeriodExpiresDate;
  if (typeof g === 'number' && g > now) return { status: 'grace', expires: g };
  return { status: 'expired', expires: exp };
}

/** Записати підписку учня. Повертає, що зроблено (для журналу й тестів) */
async function applySub(db: Db, uid: string, tx: Tx, renewal: Renewal | null, type: string, signedAt: number, now: number): Promise<string> {
  if (tx.isUpgraded) return 'upgraded';   // стару транзакцію замінено вищим рівнем — її «відкликання» не чіпає нову
  const otid = String(tx.originalTransactionId || '');
  if (!otid) throw new IapError(400, 'bad_tx');
  const owner = await db.subByOtid(otid);
  if (owner && owner.user_id !== uid) throw new IapError(409, 'other_account');
  const cur = await db.subByUser(uid);
  const st = subStatus(tx, renewal, type, now);
  if (cur && cur.original_transaction_id === otid && cur.signed_at && Date.parse(cur.signed_at) > signedAt) return 'stale';
  // інша (з іншого Apple ID) чинна підписка, що триває довше, — лишаємо її
  if (cur && cur.original_transaction_id && cur.original_transaction_id !== otid && ['active', 'grace'].includes(cur.status)
    && cur.expires_at && Date.parse(cur.expires_at) > now && !(st.status === 'active' && (st.expires || 0) >= Date.parse(cur.expires_at))) return 'kept_other';
  await db.upsertSub({
    user_id: uid, product_id: tx.productId, original_transaction_id: otid, status: st.status, expires_at: iso(st.expires),
    environment: tx.environment, trial: isTrial(tx) && st.status === 'active', signed_at: iso(signedAt) || new Date(now).toISOString(),
    app_account_token: tx.appAccountToken && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : null, updated_at: new Date(now).toISOString(),
  });
  return st.status;
}

async function applyExtra(db: Db, uid: string, tx: Tx): Promise<string> {
  const minutes = EXTRA_PRODUCTS[tx.productId];
  const have = await db.extraByTx(String(tx.transactionId));
  if (have && have.user_id !== uid) throw new IapError(409, 'other_account');
  const revoked = iso(tx.revocationDate);
  if (!have) {
    await db.insertExtra({ transaction_id: String(tx.transactionId), user_id: uid, product_id: tx.productId, month: warsawMonth(tx.purchaseDate || Date.now()),
      voice_minutes: minutes, environment: tx.environment, revoked_at: revoked });
  } else if (revoked && !have.revoked_at) await db.setExtraRevoked(have.transaction_id, revoked);
  return revoked ? 'extra_revoked' : 'extra';
}

/** Учень після покупки / відновлення / Transaction.updates надсилає підписану транзакцію. Власник — лише той, чий uuid у appAccountToken
 *  (без токена — якщо транзакцію ще не прив'язано до іншого учня). */
export async function verifyPurchase(db: Db, uid: string, jws: unknown, o: Opts): Promise<{ result: string; productId: string }> {
  const now = o.now ?? Date.now();
  const tx = await verified<Tx>(jws, o);
  checkApp(tx.bundleId, tx.environment, o);
  if (tx.appAccountToken && String(tx.appAccountToken).toLowerCase() !== uid.toLowerCase()) throw new IapError(403, 'other_account');
  if (tx.productId in EXTRA_PRODUCTS) return { result: await applyExtra(db, uid, tx), productId: tx.productId };
  if (!SUB_PRODUCTS.includes(tx.productId)) throw new IapError(400, 'unknown_product');
  return { result: await applySub(db, uid, tx, null, '', tx.signedDate || now, now), productId: tx.productId };
}

/** App Store Server Notifications V2: { signedPayload }. Повертає опис (у відповідь 200); недовірені дані — IapError 400 */
export async function handleNotification(db: Db, signedPayload: unknown, o: Opts): Promise<string> {
  const now = o.now ?? Date.now();
  type Payload = { notificationType?: string; subtype?: string; signedDate?: number; data?: { bundleId?: string; environment?: string; signedTransactionInfo?: string; signedRenewalInfo?: string } };
  const p = await verified<Payload>(signedPayload, o);
  const d = p.data || {};
  checkApp(d.bundleId, d.environment, o);
  const type = String(p.notificationType || '');
  if (type === 'TEST') return 'test';
  if (!d.signedTransactionInfo) return 'no_transaction';
  const tx = await verified<Tx>(d.signedTransactionInfo, o);
  checkApp(tx.bundleId, tx.environment, o);
  const renewal = d.signedRenewalInfo ? await verified<Renewal>(d.signedRenewalInfo, o) : null;
  if (renewal && renewal.originalTransactionId && renewal.originalTransactionId !== tx.originalTransactionId) throw new IapError(400, 'bad_renewal');

  if (tx.productId in EXTRA_PRODUCTS) {
    const have = await db.extraByTx(String(tx.transactionId));
    if (type === 'REFUND' && have) { await db.setExtraRevoked(have.transaction_id, iso(tx.revocationDate) || new Date(now).toISOString()); return 'extra_revoked'; }
    if (type === 'REFUND_REVERSED' && have) { await db.setExtraRevoked(have.transaction_id, null); return 'extra_restored'; }
    const uid = tx.appAccountToken && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : have?.user_id;
    if (!uid || type === 'CONSUMPTION_REQUEST') return 'skip';
    return await applyExtra(db, uid, tx).catch(e => (e instanceof IapError && e.status === 409 ? 'conflict' : Promise.reject(e)));
  }
  if (!SUB_PRODUCTS.includes(tx.productId)) return 'unknown_product';
  const byOtid = await db.subByOtid(String(tx.originalTransactionId || ''));
  const uid = tx.appAccountToken && UUID.test(tx.appAccountToken) ? tx.appAccountToken.toLowerCase() : byOtid?.user_id;
  if (!uid) return 'no_user';
  try {
    return await applySub(db, uid, tx, renewal, type, p.signedDate || tx.signedDate || now, now);
  } catch (e) {
    if (e instanceof IapError && (e.status === 409 || e.status === 404)) return e.code;
    throw e;
  }
}
