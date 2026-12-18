-- Mémoire de Jarvis : historique des conversations + profil de préférences.
-- HYPOTHÈSE : un seul utilisateur pour l'instant (pas d'auth). La colonne
-- user_id vaut 'default' ; elle pourra devenir une référence à auth.users
-- quand l'authentification sera ajoutée.
-- Accès uniquement côté serveur (routes API Next.js) avec la clé service_role :
-- RLS activé SANS policy, donc la clé publique (anon) ne peut rien lire.

create table if not exists public.conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null default 'default',
  title       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  conversation_id  uuid not null references public.conversations(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  created_at       timestamptz not null default now()
);
create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at);

-- Profil : une ligne par préférence (clé/valeur), injecté dans le prompt système.
create table if not exists public.preferences (
  id          bigint generated always as identity primary key,
  user_id     text not null default 'default',
  key         text not null,
  value       text not null,
  updated_at  timestamptz not null default now(),
  unique (user_id, key)
);

alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.preferences   enable row level security;
