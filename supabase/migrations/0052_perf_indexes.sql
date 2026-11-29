-- 0052 · Supabase Advisors (продуктивність, 2026-11-29): індекси для зовнішніх ключів; auth.uid() у правилах журналу згод — один раз на запит
create index if not exists chat_blocks_blocked_idx on public.chat_blocks (blocked_id);
create index if not exists chat_challenges_created_by_idx on public.chat_challenges (created_by);
create index if not exists chat_duel_results_user_idx on public.chat_duel_results (user_id);
create index if not exists chat_duels_created_by_idx on public.chat_duels (created_by);
create index if not exists chat_group_invites_from_idx on public.chat_group_invites (from_id);
create index if not exists chat_group_invites_to_idx on public.chat_group_invites (to_id);
create index if not exists chat_homework_created_by_idx on public.chat_homework (created_by);
create index if not exists chat_homework_tasks_user_idx on public.chat_homework_tasks (user_id);
create index if not exists chat_messages_reply_to_idx on public.chat_messages (reply_to);
create index if not exists chat_reactions_user_idx on public.chat_reactions (user_id);
create index if not exists chat_rooms_created_by_idx on public.chat_rooms (created_by);
create index if not exists chat_rooms_pinned_by_idx on public.chat_rooms (pinned_by);
create index if not exists chat_rooms_pinned_id_idx on public.chat_rooms (pinned_id);
create index if not exists moderation_log_admin_idx on public.moderation_log (admin_id);

alter policy consent_log_insert_own2 on public.consent_log with check (user_id = (select auth.uid()));
alter policy consent_log_select_own2 on public.consent_log using (user_id = (select auth.uid()));
alter policy consent_log_insert_own on public.consent_log_v0 with check (user_id = (select auth.uid()));
alter policy consent_log_select_own on public.consent_log_v0 using (user_id = (select auth.uid()));
