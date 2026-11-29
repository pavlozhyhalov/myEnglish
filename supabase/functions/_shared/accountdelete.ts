// Повне видалення акаунта (2026-11-26; спільне з 2026-11-29 — план юридичного захисту T5/T15):
// файли в бакетах → запис у журнал видалень (sha256 id, міграція 0046) → auth.users (таблиці — каскадом).
// Викликають: функція `account` (учень сам), `admin` (адміністратор: неповнолітній, порушник), `backup` (повторне видалення після відновлення копії).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.118.0';

export async function sha256hex(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function listAll(sb: SupabaseClient, bucket: string, prefix: string, depth = 2): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error || !data?.length) break;
    for (const it of data) {
      const p = `${prefix}/${it.name}`;
      if (it.id) out.push(p);
      else if (depth > 0) out.push(...await listAll(sb, bucket, p, depth - 1));
    }
    if (data.length < 1000) break;
  }
  return out;
}
async function removeAll(sb: SupabaseClient, bucket: string, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from(bucket).remove(paths.slice(i, i + 100));
    if (error) console.error('remove', bucket, error.message);
  }
}

/** Видалити людину повністю; true — видалено (або вже не було) */
export async function deleteAccountCompletely(admin: SupabaseClient, uid: string) {
  const clips = await listAll(admin, 'voice-clips', uid, 2);
  const { data: voice } = await admin.from('chat_messages').select('audio_path').eq('user_id', uid).not('audio_path', 'is', null).limit(20000);
  const { data: fbs } = await admin.from('feedback').select('image_path').eq('user_id', uid).not('image_path', 'is', null);
  await Promise.all([
    removeAll(admin, 'voice-clips', clips),
    removeAll(admin, 'chat-voice', (voice || []).map(r => r.audio_path as string).filter(Boolean)),
    removeAll(admin, 'feedback', [...(fbs || []).map(r => r.image_path as string).filter(Boolean), ...await listAll(admin, 'feedback', uid, 0)]),
  ]);
  // журнал видалень — до самого видалення: якщо далі збій, повторне видалення доробить
  await admin.from('deleted_accounts').upsert({ id_hash: await sha256hex(uid) }, { onConflict: 'id_hash', ignoreDuplicates: true });
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error && !/not.?found/i.test(error.message)) throw new Error('deleteUser: ' + error.message);
  return true;
}

/** Після відновлення копії: акаунти з журналу видалень, що «воскресли», видаляються знову. Повертає кількість */
export async function purgeDeleted(admin: SupabaseClient) {
  const { data: rows } = await admin.from('deleted_accounts').select('id_hash').limit(100000);
  const dead = new Set((rows || []).map(r => r.id_hash as string));
  if (!dead.size) return 0;
  let n = 0;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error('listUsers: ' + error.message);
    const users = data?.users || [];
    for (const u of users) if (dead.has(await sha256hex(u.id))) { await deleteAccountCompletely(admin, u.id); n++; }
    if (users.length < 1000) break;
  }
  return n;
}
