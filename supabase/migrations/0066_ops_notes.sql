-- Службові нотатки власника (паролі демо-акаунтів тощо) — поза публічним репозиторієм.
-- RLS увімкнено без політик: anon і authenticated не бачать нічого; читає лише service_role / SQL у панелі (і Claude через Supabase MCP).
create table if not exists public.ops_notes (
  key text primary key,
  value text not null,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.ops_notes enable row level security;
