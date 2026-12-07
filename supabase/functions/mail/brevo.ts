// Відправка через Brevo (HTTP API, сервери в ЄС). Викликається лише в режимі live (mail_settings.mode = 'live' + MAIL_MODE=live + BREVO_API_KEY).
// Відправник hello@speakavo.com, відповіді — на support@speakavo.com; навчальні листи — із заголовками відписки одним кліком (RFC 8058).
import { FROM, REPLY_TO, type Mail } from './templates.ts';

export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Тіло запиту Brevo (окремо — для тестів) */
export function brevoBody(o: { to: string; mail: Mail; kind: string; oneClick: string | null }) {
  const headers: Record<string, string> = {};
  if (o.oneClick) {
    headers['List-Unsubscribe'] = `<${o.oneClick}>, <mailto:support@speakavo.com?subject=unsubscribe>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  return {
    sender: FROM, replyTo: REPLY_TO, to: [{ email: o.to }],
    subject: o.mail.subject, htmlContent: o.mail.html, textContent: o.mail.text,
    ...(Object.keys(headers).length ? { headers } : {}), tags: [`speakavo-${o.kind}`],
  };
}

export async function sendBrevo(key: string, o: { to: string; mail: Mail; kind: string; oneClick: string | null }, fetcher: typeof fetch = fetch): Promise<{ messageId: string }> {
  if (!key) throw new Error('no_key');
  const r = await fetcher(BREVO_URL, {
    method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(brevoBody(o)), signal: AbortSignal.timeout(15000),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`brevo ${r.status} ${String(body?.code || '')}`.trim());
  return { messageId: String(body?.messageId || '') };
}
