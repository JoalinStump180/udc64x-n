-- AI Chat Ask Logger: Supabase schema
-- Run this entire script in Supabase Dashboard -> SQL Editor.
-- One row per conversation / ask / answer / recycle item.
-- RLS ensures each signed-in Supabase user can access only their own rows.

create table if not exists public.ai_chat_items (
  owner_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null,
  kind text not null check (kind in ('conversation', 'ask', 'answer', 'recycle')),
  conv_key text not null default '',
  platform text not null default '',
  conversation_id text not null default '',
  ts bigint not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, item_key)
);

create index if not exists ai_chat_items_owner_kind_ts_idx
  on public.ai_chat_items (owner_id, kind, ts desc);

create index if not exists ai_chat_items_owner_conv_idx
  on public.ai_chat_items (owner_id, conv_key, kind);

alter table public.ai_chat_items enable row level security;

grant select, insert, update, delete
  on public.ai_chat_items to authenticated;

drop policy if exists "Users manage their own AI chat items" on public.ai_chat_items;
create policy "Users manage their own AI chat items"
  on public.ai_chat_items
  for all
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Optional: supports future JSONB containment filters.
-- Current Explorer batch-loads and searches locally.
create index if not exists ai_chat_items_data_gin_idx
  on public.ai_chat_items using gin (data);
