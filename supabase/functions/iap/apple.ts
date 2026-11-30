// Перевірка підписаних даних Apple (JWS, StoreKit 2 / App Store Server Notifications V2) — без сторонніх бібліотек, лише WebCrypto.
// Працює і в Deno (edge-функція), і в Node ≥ 22 (тести: iap_test.mjs).
//
// Що перевіряється (як в офіційній бібліотеці Apple app-store-server-library, SignedDataVerifier):
//  1) заголовок: alg = ES256, x5c — рівно 3 сертифікати (лист, проміжний, корінь);
//  2) корінь — саме Apple Root CA - G3: SHA-256 відбиток DER збігається з вшитим (сертифікат публічний, секретів не треба);
//  3) підписи ланцюга: проміжний підписаний коренем, лист — проміжним (ECDSA P-256/P-384, SHA-256/384); назви видавців збігаються;
//  4) розширення Apple: лист має OID 1.2.840.113635.100.6.11.1, проміжний — 1.2.840.113635.100.6.2.1 і cA = true;
//  5) сертифікати чинні на час підпису даних (signedDate; без нього — зараз);
//  6) підпис JWS ключем листа (ES256).
// Будь-яка невідповідність — виняток AppleJwsError; дані з непідтвердженого JWS не використовуються.

/** SHA-256 відбиток Apple Root CA - G3 (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer) */
export const APPLE_ROOT_G3_SHA256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';
const OID_LEAF = '1.2.840.113635.100.6.11.1';
const OID_INTERMEDIATE = '1.2.840.113635.100.6.2.1';
const OID_BASIC_CONSTRAINTS = '2.5.29.19';
const CURVES: Record<string, { name: string; size: number }> = {
  '1.2.840.10045.3.1.7': { name: 'P-256', size: 32 },
  '1.3.132.0.34': { name: 'P-384', size: 48 },
};
const SIG_HASH: Record<string, string> = { '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384' };

export class AppleJwsError extends Error {}
const fail = (m: string): never => { throw new AppleJwsError(m); };

// ---------- DER ----------
type Node = { tag: number; start: number; body: number; end: number };
function tlv(b: Uint8Array, pos: number, limit = b.length): Node {
  if (pos + 2 > limit) fail('der');
  const tag = b[pos];
  let len = b[pos + 1], p = pos + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 4 || p + n > limit) fail('der');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[p++];
  }
  if (p + len > limit) fail('der');
  return { tag, start: pos, body: p, end: p + len };
}
function kids(b: Uint8Array, n: Node): Node[] {
  const out: Node[] = [];
  for (let p = n.body; p < n.end;) { const c = tlv(b, p, n.end); out.push(c); p = c.end; }
  return out;
}
function oid(b: Uint8Array, n: Node): string {
  if (n.tag !== 0x06) fail('oid');
  const v = b.subarray(n.body, n.end);
  const parts: number[] = [Math.floor(v[0] / 40), v[0] % 40];
  let x = 0;
  for (let i = 1; i < v.length; i++) { x = x * 128 + (v[i] & 0x7f); if (!(v[i] & 0x80)) { parts.push(x); x = 0; } }
  return parts.join('.');
}
function time(b: Uint8Array, n: Node): number {
  const s = new TextDecoder().decode(b.subarray(n.body, n.end));
  const m = n.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s) : n.tag === 0x18 ? /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s) : null;
  if (!m) fail('time');
  let y = Number(m![1]);
  if (n.tag === 0x17) y += y < 50 ? 2000 : 1900;
  return Date.UTC(y, Number(m![2]) - 1, Number(m![3]), Number(m![4]), Number(m![5]), Number(m![6]));
}
const eq = (a: Uint8Array, c: Uint8Array) => a.length === c.length && a.every((v, i) => v === c[i]);

type Cert = {
  der: Uint8Array; tbs: Uint8Array; sigHash: string; sig: Uint8Array;
  issuer: Uint8Array; subject: Uint8Array; notBefore: number; notAfter: number;
  spki: Uint8Array; curve: { name: string; size: number }; exts: Map<string, Uint8Array>;
};
function parseCert(der: Uint8Array): Cert {
  const root = tlv(der, 0);
  if (root.tag !== 0x30 || root.end !== der.length) fail('cert');
  const [tbsN, algN, sigN] = kids(der, root);
  if (!tbsN || tbsN.tag !== 0x30 || !algN || !sigN || sigN.tag !== 0x03) fail('cert');
  const t = kids(der, tbsN);
  let i = t[0]?.tag === 0xa0 ? 1 : 0;   // [0] version
  i++;                                   // serialNumber
  i++;                                   // signature AlgorithmIdentifier
  const issuerN = t[i++], validityN = t[i++], subjectN = t[i++], spkiN = t[i++];
  if (!issuerN || !validityN || !subjectN || !spkiN) fail('cert');
  const [nb, na] = kids(der, validityN);
  const spkiAlg = kids(der, kids(der, spkiN)[0]);
  if (oid(der, spkiAlg[0]) !== '1.2.840.10045.2.1') fail('key');   // id-ecPublicKey
  const curve = CURVES[oid(der, spkiAlg[1])] || fail('curve');
  const exts = new Map<string, Uint8Array>();
  for (const x of t.slice(i)) {
    if (x.tag !== 0xa3) continue;
    for (const e of kids(der, kids(der, x)[0])) {
      const f = kids(der, e);
      exts.set(oid(der, f[0]), der.subarray(f[f.length - 1].body, f[f.length - 1].end));
    }
  }
  const sigHash = SIG_HASH[oid(der, kids(der, algN)[0])] || fail('sigalg');
  return {
    der, tbs: der.subarray(tbsN.start, tbsN.end), sigHash, sig: der.subarray(sigN.body + 1, sigN.end),
    issuer: der.subarray(issuerN.start, issuerN.end), subject: der.subarray(subjectN.start, subjectN.end),
    notBefore: time(der, nb), notAfter: time(der, na), spki: der.subarray(spkiN.start, spkiN.end), curve, exts,
  };
}
/** DER ECDSA-Sig-Value (SEQUENCE {r, s}) → r‖s фіксованої довжини (формат WebCrypto) */
function derSigToRaw(sig: Uint8Array, size: number): Uint8Array {
  const seq = tlv(sig, 0);
  if (seq.tag !== 0x30) fail('sig');
  const out = new Uint8Array(size * 2);
  kids(sig, seq).forEach((n, k) => {
    if (n.tag !== 0x02 || k > 1) fail('sig');
    let v = sig.subarray(n.body, n.end);
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) fail('sig');
    out.set(v, size * (k + 1) - v.length);
  });
  return out;
}
function isCA(c: Cert): boolean {
  const v = c.exts.get(OID_BASIC_CONSTRAINTS);
  if (!v) return false;
  const seq = tlv(v, 0);
  const f = kids(v, seq);
  return !!f[0] && f[0].tag === 0x01 && v[f[0].body] !== 0;
}

// ---------- base64 ----------
function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const b64url = (s: string) => b64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
// копія в окремий ArrayBuffer — WebCrypto не приймає підмасиви SharedArrayBuffer і подібне
const ab = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;

async function key(c: Cert) {
  return crypto.subtle.importKey('spki', ab(c.spki), { name: 'ECDSA', namedCurve: c.curve.name }, false, ['verify']);
}
async function signedBy(child: Cert, parent: Cert) {
  if (!eq(child.issuer, parent.subject)) fail('chain_name');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: child.sigHash }, await key(parent), ab(derSigToRaw(child.sig, parent.curve.size)), ab(child.tbs));
  if (!ok) fail('chain_sig');
}

/** Ланцюг x5c [лист, проміжний, корінь] (DER): корінь за відбитком, підписи, OID Apple, чинність на час at → ключ листа (P-256) */
export async function verifyChain(ders: Uint8Array[], at: number, rootSha256 = APPLE_ROOT_G3_SHA256): Promise<CryptoKey> {
  if (ders.length !== 3) fail('x5c');
  const rootHash = hex(await crypto.subtle.digest('SHA-256', ab(ders[2])));
  if (rootHash !== rootSha256.toLowerCase()) fail('root');
  const [leaf, mid, root] = ders.map(parseCert);
  for (const c of [leaf, mid, root]) if (at < c.notBefore || at > c.notAfter) fail('expired_cert');
  if (!leaf.exts.has(OID_LEAF)) fail('leaf_oid');
  if (!mid.exts.has(OID_INTERMEDIATE) || !isCA(mid)) fail('intermediate_oid');
  if (!isCA(root)) fail('root_ca');
  await signedBy(mid, root);
  await signedBy(leaf, mid);
  if (leaf.curve.name !== 'P-256') fail('leaf_curve');
  return key(leaf);
}

export type JwsOptions = { rootSha256?: string; now?: number };

/** Перевірити JWS Apple й повернути його вміст (payload). Помилка — AppleJwsError */
export async function verifyAppleJws<T = Record<string, unknown>>(jws: unknown, opts: JwsOptions = {}): Promise<T> {
  if (typeof jws !== 'string' || jws.length > 60000) fail('format');
  const parts = (jws as string).split('.');
  if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) fail('format');
  let header: { alg?: string; x5c?: unknown }, payload: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  } catch { return fail('format'); }
  if (header.alg !== 'ES256') fail('alg');
  const x5c = header.x5c;
  if (!Array.isArray(x5c) || x5c.length !== 3 || x5c.some(c => typeof c !== 'string')) fail('x5c');
  let ders: Uint8Array[];
  try { ders = (x5c as string[]).map(b64); } catch { return fail('x5c'); }
  const at = typeof payload!.signedDate === 'number' ? payload!.signedDate as number : (opts.now ?? Date.now());
  const leafKey = await verifyChain(ders, at, opts.rootSha256);
  const sig = b64url(parts[2]);
  if (sig.length !== 64) fail('sig');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, leafKey, ab(sig), ab(new TextEncoder().encode(parts[0] + '.' + parts[1])));
  if (!ok) fail('sig');
  return payload! as T;
}
