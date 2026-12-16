-- =====================================================================
-- ANARCHY LEAGUE — 0002 : ce qu'il faut au bot pour gérer équipes et joueurs
-- =====================================================================

-- Un joueur peut être inscrit dans un roster avant d'avoir lié son compte Discord
-- (ex. nom saisi à la main) : discord_id devient facultatif.
alter table public.profiles alter column discord_id drop not null;

-- Nom affiché dans les rosters (pseudo Discord ou IGN au moment de l'inscription)
alter table public.profiles add column if not exists display_name text;

-- Plateforme déclarée avec /link-ign (PC, PlayStation, Xbox, Nintendo Switch)
alter table public.profiles add column if not exists platform text;

-- Rôle du joueur dans son équipe pour la saison (FRONTLINE, DAMAGE…)
alter table public.roster_entries add column if not exists role public.player_role not null default 'FLEX';

-- Lien temporaire avec Challonge, le temps de la transition
alter table public.teams add column if not exists challonge_participant_id text;

-- Saison 1 créée d'office (inscriptions ouvertes) s'il n'existe encore aucune saison
insert into public.seasons (number, name, status)
select 1, 'Saison 1', 'registration'
where not exists (select 1 from public.seasons);
