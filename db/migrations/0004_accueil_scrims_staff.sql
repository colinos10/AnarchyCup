-- =====================================================================
-- Anarchy Cup : échéance affichée sur l'accueil, scrims, tickets du site
-- =====================================================================

-- Compte à rebours de l'accueil (ex. « Début du seeding »), réglé avec /ligue echeance
alter table public.seasons add column if not exists milestone_label text;
alter table public.seasons add column if not exists milestone_at timestamptz;

-- Scrims : une équipe propose un créneau, une autre l'accepte
create table if not exists public.scrims (
  id                uuid primary key default gen_random_uuid(),
  season_id         uuid not null references public.seasons (id) on delete cascade,
  team_id           uuid not null references public.teams (id) on delete cascade,
  created_by        uuid references public.profiles (id) on delete set null,
  scheduled_at      timestamptz not null,
  best_of           int not null default 3 check (best_of in (1, 3, 5)),
  note              text check (char_length(note) <= 300),
  status            text not null default 'open' check (status in ('open', 'booked', 'cancelled')),
  opponent_team_id  uuid references public.teams (id) on delete set null,
  accepted_by       uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (opponent_team_id is null or opponent_team_id <> team_id)
);
create index if not exists scrims_upcoming on public.scrims (scheduled_at) where status <> 'cancelled';

-- Tickets ouverts depuis le site (« Contacter le staff »)
alter table public.tickets add column if not exists category text;
alter table public.tickets add column if not exists subject text;
alter table public.tickets add column if not exists discord_message_id text;
alter table public.tickets add column if not exists claimed_by uuid references public.profiles (id) on delete set null;
