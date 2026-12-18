// Edge Function `account` (2026-11-26, App Store 5.1.1(v), GDPR ст. 15/17/20):
//  - `delete` — видалити акаунт назавжди: файли користувача в бакетах (voice-clips/<uid>/…, chat-voice/<room>/<uid>/…, feedback/<uid>/…),
//    потім auth.users — усі таблиці чистяться каскадом (FK on delete cascade / set null). Пароль клієнт перевіряє сам перед викликом;
//    вхід через Apple — свіжий appleCode, сервер відкликає токен Apple (_shared/applerevoke.ts).
//  - `export` — серверна частина «Завантажити мої дані»: мої повідомлення в чатах, звернення, згоди, підписка (решта — з пристрою, вона синхронізована).
import { handler, json, HttpError } from '../_shared/http.ts';
import { authenticate } from '../_shared/auth.ts';
import { deleteAccountCompletely } from '../_shared/accountdelete.ts';
import { revokeAppleByCode } from '../_shared/applerevoke.ts';
import { sendService } from '../mail/service.ts';

Deno.serve(handler(async (req) => {
  const ctx = await authenticate(req);
  const uid = ctx.user.id;
  const p = await req.json().catch(() => ({})) as { action?: string; confirm?: string; appleCode?: string };

  if (p.action === 'export') {
    const [msgs, fb, cons, subs] = await Promise.all([
      ctx.admin.from('chat_messages').select('id, room_id, kind, body, created_at, deleted_at').eq('user_id', uid).order('created_at').limit(20000),
      ctx.admin.from('feedback').select('kind, body, route, created_at, reply, replied_at').eq('user_id', uid).order('created_at'),
      ctx.admin.from('consent_log').select('kind, granted, version, source, created_at').eq('user_id', uid).order('created_at'),
      ctx.admin.from('subscriptions').select('product_id, status, expires_at, environment, updated_at').eq('user_id', uid),   // Premium (0056)
    ]);
    return json({ chat_messages: msgs.data || [], feedback: fb.data || [], consents: cons.data || [], subscriptions: subs.data || [] }, 200, { 'Cache-Control': 'no-store' });
  }

  if (p.action === 'delete') {
    if (p.confirm !== 'DELETE') throw new HttpError(400, 'bad_request');
    // файли, журнал видалень (T5), потім користувач — каскадом усі його рядки (_shared/accountdelete.ts)
    // адресу й мову беремо до видалення — для службового листа «Акаунт видалено» (журнал без user_id: акаунта вже немає)
    const { data: prof } = await ctx.admin.from('profiles').select('data').eq('user_id', uid).maybeSingle();
    const pd = (prof?.data || {}) as { settings?: { lang?: string }; about?: { name?: string } };
    const email = ctx.user.email || '';
    // вхід через Apple — спершу відкликати доступ застосунку до Apple ID (5.1.1(v), _shared/applerevoke.ts); збій не блокує видалення
    if (p.appleCode) console.log('apple revoke', await revokeAppleByCode(String(p.appleCode)));
    try { await deleteAccountCompletely(ctx.admin, uid); } catch (e) { console.error('delete', (e as Error).message); throw new HttpError(503, 'server', 'Delete failed'); }
    if (email && ctx.user.email_confirmed_at) {
      await sendService(ctx.admin, { kind: 'account_deleted', ref: new Date().toISOString().slice(0, 10), email, lang: pd.settings?.lang || null,
        name: pd.about?.name || null, userId: null, logUser: null }).catch(e => console.error('deleted mail', (e as Error).message));
    }
    return json({ ok: true });
  }
  throw new HttpError(400, 'bad_action');
}));
