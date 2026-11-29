// Дані розробника (надавача послуги й адміністратора даних) — ОДНЕ місце (план юридичного захисту T9, 2026-11-29).
// Порожньо, доки власник не вирішить, хто розробник (рішення R1, docs/legal/plan.md). Щойно заповнено —
// «Контакти» (#/about/contacts), Політика й Умови показують ці дані самі. Особисті дані власника сюди НЕ вписувати без його рішення.
export const DEVELOPER = {
  name: '',        // назва компанії чи ім'я розробника, напр. «Example sp. z o.o.»
  address: '',     // адреса для листування (офіс / віртуальний офіс)
  reg: '',         // KRS / NIP / REGON
  email: '',       // напр. support@<домен>
  privacyEmail: '',// напр. privacy@<домен>
  phone: '',       // службовий номер (DSA trader)
};
export const hasDeveloper = () => !!DEVELOPER.name;
/** Рядок «назва, адреса, реєстрація» для документів (порожньо, якщо даних немає) */
export const developerLine = () => [DEVELOPER.name, DEVELOPER.address, DEVELOPER.reg].filter(Boolean).join(', ');
