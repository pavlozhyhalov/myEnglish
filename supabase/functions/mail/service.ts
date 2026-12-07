// Службові листи поза щогодинним розкладом (2026-12-07): «Розробник відповів» (з run у index.ts) і «Акаунт видалено» (з функції account).
// Без згоди (службові), але з тими самими запобіжниками: режим розсилок (off → нічого, dry_run → лише журнал), стоп-список адрес (bounce, скарга).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';
import { liveReady, sha256hex, addressBlocked, greetName, mailLang, type MailKind, type Settings, type Suppress } from './logic.ts';
import { render } from './templates.ts';
import { sendBrevo } from './brevo.ts';

export type ServiceResult = 'off' | 'blocked' | 'dup' | 'dry_run' | 'sent' | 'failed';

/** logUser — кому записати в журнал (null — коли акаунта вже немає); userId — для стоп-списку */
export async function sendService(db: SupabaseClient, o: {
  kind: MailKind; ref: string; email: string; lang: string | null; name: string | null; userId: string | null; logUser: string | null;
}): Promise<ServiceResult> {
  const email = String(o.email || '').trim();
  if (!email) return 'blocked';
  const { data: st } = await db.from('mail_settings').select('mode').eq('id', 'main').maybeSingle();
  const mode = (st?.mode || 'dry_run') as Settings['mode'];
  if (mode === 'off') return 'off';
  const hash = await sha256hex(email.toLowerCase());
  const { data: sups } = await db.from('email_suppress').select('reason, at, user_id, email_hash')
    .or(o.userId ? `user_id.eq.${o.userId},email_hash.eq.${hash}` : `email_hash.eq.${hash}`).limit(50);
  if (addressBlocked((sups || []) as Suppress[])) return 'blocked';
  const live = liveReady({ mode }, { MAIL_MODE: Deno.env.get('MAIL_MODE') || '', BREVO_API_KEY: Deno.env.get('BREVO_API_KEY') || '' });
  const lang = mailLang({ lang: o.lang });
  const { data: row, error } = await db.from('email_log').insert({ user_id: o.logUser, kind: o.kind, ref: o.ref, service: true, status: live ? 'sent' : 'dry_run', dry_run: !live, lang })
    .select('id').single();
  if (error) { if (error.code === '23505') return 'dup'; console.error('email_log insert', error.message); return 'failed'; }
  if (!live) return 'dry_run';
  try {
    const mail = render(o.kind, lang, { name: greetName(o.name, lang) }, { service: true });
    const r = await sendBrevo(Deno.env.get('BREVO_API_KEY') || '', { to: email, mail, kind: o.kind, oneClick: null });
    await db.from('email_log').update({ provider_id: r.messageId.slice(0, 200), updated_at: new Date().toISOString() }).eq('id', row.id);
    return 'sent';
  } catch (e) {
    console.error('service mail', o.kind, (e as Error).message?.slice(0, 200));
    await db.from('email_log').update({ status: 'failed', provider_id: String((e as Error).message || 'error').slice(0, 200), updated_at: new Date().toISOString() }).eq('id', row.id);
    return 'failed';
  }
}
