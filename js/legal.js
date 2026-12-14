// Дані розробника (надавача послуги й адміністратора даних) — ОДНЕ місце (план юридичного захисту T9, 2026-11-29).
// R1 (2026-11-29): розробник — фізична особа в Україні; порожньо, доки власник не назве особу (docs/legal/plan.md). Щойно заповнено —
// «Контакти» (#/about/contacts), Політика й Умови показують ці дані самі. Особисті дані власника сюди НЕ вписувати без його рішення.
export const DEVELOPER = {
  name: 'Anatolii Zhyhalov',   // розробник — фізична особа в Україні (R1, рішення власника 2026-11-29)
  address: 'vul. Zhovtneva 15A, Korobivka, Zolotoniskyi raion, Cherkaska oblast, 19772, Ukraine',   // власник 2026-12-14: «Публікуй» — трейдер (DSA), як у App Store Connect
  reg: '',         // для фізичної особи — порожньо (РНОКПП не публікувати)
  email: 'support@speakavo.com',      // пересилання — Cloudflare Email Routing (адреса призначення не публікується)
  privacyEmail: 'privacy@speakavo.com',
  phone: '',       // не публікується (власник 2026-11-29: «Телефон прибери»); потрібен лише для статусу трейдера в App Store
};
export const hasDeveloper = () => !!DEVELOPER.name;
/** Рядок «назва, адреса, реєстрація» для документів (порожньо, якщо даних немає) */
export const developerLine = () => [DEVELOPER.name, DEVELOPER.address, DEVELOPER.reg].filter(Boolean).join(', ');

// Представник у ЄС (GDPR ст. 27) — рішення власника 2026-11-29: безоплатно, за письмовим дорученням розробника;
// публічно — лише як представник, не розробник. Адреса в ЄС — від власника (2026-11-29).
export const EU_REP = {
  name: 'Pavlo Zhyhalov',
  address: 'Pod Dębami 1, 30-389 Kraków, Polska',   // власник 2026-11-29
  email: 'privacy@speakavo.com',
};
export const hasEuRep = () => !!EU_REP.name;
export const euRepLine = () => [EU_REP.name, EU_REP.address, EU_REP.email].filter(Boolean).join(' · ');
