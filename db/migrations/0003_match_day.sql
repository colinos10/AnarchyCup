-- =====================================================================
-- Anarchy Cup : jour de match sur Discord
--   * ouverture / fermeture du check-in (le bot ne repasse pas deux fois)
--   * secret par match pour les liens POV (VDO.Ninja)
--   * qui a enregistré le résultat d'une manche
-- =====================================================================

alter table public.matches add column if not exists checkin_opened_at timestamptz;
alter table public.matches add column if not exists checkin_closed_at timestamptz;
alter table public.matches add column if not exists pov_secret text;

alter table public.games add column if not exists recorded_by uuid references public.profiles (id) on delete set null;
alter table public.games add column if not exists recorded_at timestamptz;

create index if not exists matches_upcoming on public.matches (scheduled_at)
  where status in ('scheduled', 'checkin', 'live', 'postponed');
