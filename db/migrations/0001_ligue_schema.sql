-- =====================================================================
-- ANARCHY LEAGUE — Schéma de base (étape 1)
-- Saisons, divisions, équipes, rosters, matchs, manches, drafts,
-- déclarations de score, tickets, recrutement, notifications, classement.
--
-- Qui écrit quoi :
--   * Seuls le bot Discord et le serveur du site se connectent à la base,
--     avec l'utilisateur PostgreSQL du projet (DATABASE_URL).
--   * Les droits des joueurs (modifier son profil, ses annonces, répondre
--     à une invitation…) sont vérifiés dans le code du site et du bot.
--   * La connexion des joueurs se fait avec Discord (OAuth) sur le site ;
--     les sessions sont stockées dans la table « sessions ».
-- =====================================================================


-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.season_status as enum (
  'draft',          -- en préparation par le staff
  'registration',   -- inscriptions ouvertes
  'seeding',        -- rondes suisses de placement
  'division',       -- ligue par division
  'playoffs',
  'barrages',
  'finished'
);

create type public.match_phase as enum ('seeding', 'division', 'playoffs', 'barrage');

create type public.match_status as enum (
  'scheduled',      -- programmé
  'checkin',        -- check-in ouvert
  'live',           -- en cours
  'reported',       -- score déclaré, en attente de confirmation adverse
  'disputed',       -- désaccord : ticket ouvert
  'confirmed',      -- résultat officiel
  'forfeit',        -- forfait (résultat officiel)
  'postponed',      -- reporté
  'cancelled'
);

create type public.player_role as enum ('FRONTLINE', 'DAMAGE', 'SUPPORT', 'FLANK', 'FLEX');
create type public.region as enum ('EU', 'NA', 'BR', 'LATAM', 'SEA', 'OCE', 'OTHER');
create type public.invitation_status as enum ('pending', 'accepted', 'declined', 'cancelled', 'expired');
create type public.report_status as enum ('pending', 'confirmed', 'disputed', 'superseded');
create type public.ticket_status as enum ('open', 'resolved', 'closed');
create type public.recruitment_type as enum ('lft', 'lfp');   -- joueur cherche équipe / équipe recrute
create type public.post_status as enum ('open', 'closed', 'archived');
create type public.draft_action as enum ('ban', 'pick');

-- ---------------------------------------------------------------------
-- Profils joueurs (1 ligne par compte Supabase Auth, connecté via Discord)
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key default gen_random_uuid(),
  discord_id       text not null unique,
  discord_username text,
  avatar_url       text,
  paladins_ign     text,                        -- pseudo in-game
  paladins_id      text unique,                 -- ID Paladins
  region           public.region not null default 'EU',
  main_role        public.player_role,
  twitch_url       text,
  has_wolper       boolean not null default false,  -- mod de spectate installé
  is_admin         boolean not null default false,
  is_caster        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Sessions de connexion au site (après la connexion Discord)
create table public.sessions (
  id           text primary key,                 -- jeton aléatoire stocké dans le cookie (haché côté serveur)
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  user_agent   text
);

create index sessions_profile on public.sessions (profile_id);
create index sessions_expiry  on public.sessions (expires_at);

-- ---------------------------------------------------------------------
-- Saisons et divisions
-- ---------------------------------------------------------------------
create table public.seasons (
  id                   uuid primary key default gen_random_uuid(),
  number               int not null unique check (number > 0),
  name                 text not null,
  status               public.season_status not null default 'draft',
  max_teams            int not null default 18 check (max_teams > 1),
  registration_opens_at  timestamptz,
  registration_closes_at timestamptz,
  starts_at            timestamptz,
  ends_at              timestamptz,
  created_at           timestamptz not null default now()
);

-- Une seule saison « en cours » (hors brouillon et terminée) à la fois
create unique index one_active_season
  on public.seasons ((true))
  where status not in ('draft', 'finished');

create table public.divisions (
  id         uuid primary key default gen_random_uuid(),
  season_id  uuid not null references public.seasons (id) on delete cascade,
  tier       int not null check (tier > 0),          -- 1 = D1 (la plus haute)
  name       text not null,                           -- « Division 1 »
  unique (season_id, tier)
);

-- ---------------------------------------------------------------------
-- Équipes (permanentes d'une saison à l'autre)
-- ---------------------------------------------------------------------
create table public.teams (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 40),
  tag           text not null check (tag ~ '^[A-Z0-9]{2,6}$'),
  logo_url      text,
  captain_id    uuid references public.profiles (id) on delete set null,
  region        public.region not null default 'EU',
  discord_role_id   text,                 -- rôle Discord de l'équipe
  discord_voice_id  text,                 -- salon vocal de l'équipe
  created_at    timestamptz not null default now(),
  disbanded_at  timestamptz
);

create unique index teams_name_unique on public.teams (lower(name)) where disbanded_at is null;
create unique index teams_tag_unique  on public.teams (tag)         where disbanded_at is null;

-- Participation d'une équipe à une saison
create table public.season_teams (
  season_id        uuid not null references public.seasons (id) on delete cascade,
  team_id          uuid not null references public.teams (id) on delete cascade,
  division_id      uuid references public.divisions (id) on delete set null,  -- division officielle
  indicative_tier  int,                       -- division indicative (chapeaux du seeding)
  seed             int,                       -- place au classement du seeding
  jokers_used      int not null default 0 check (jokers_used between 0 and 2),
  forfeits         int not null default 0 check (forfeits >= 0),
  disqualified_at  timestamptz,
  registered_at    timestamptz not null default now(),
  primary key (season_id, team_id)
);

create index season_teams_division on public.season_teams (division_id);

-- Roster d'une équipe pour une saison (historique conservé : left_at)
create table public.roster_entries (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null,
  team_id        uuid not null,
  profile_id     uuid not null references public.profiles (id) on delete cascade,
  is_substitute  boolean not null default false,
  via_joker      boolean not null default false,
  joined_at      timestamptz not null default now(),
  left_at        timestamptz,
  foreign key (season_id, team_id) references public.season_teams (season_id, team_id) on delete cascade
);

-- Règle : une seule équipe par joueur et par saison
create unique index roster_one_team_per_season
  on public.roster_entries (season_id, profile_id)
  where left_at is null;

-- Règle : 7 joueurs maximum (5 titulaires + 2 remplaçants)
create or replace function public.check_roster_size()
returns trigger
language plpgsql
as $$
declare
  active_count int;
begin
  if new.left_at is not null then
    return new;
  end if;
  select count(*) into active_count
  from public.roster_entries
  where season_id = new.season_id
    and team_id = new.team_id
    and left_at is null
    and id <> new.id;
  if active_count >= 7 then
    raise exception 'Roster complet : 7 joueurs maximum par équipe';
  end if;
  return new;
end;
$$;

create trigger roster_size_limit
  before insert or update on public.roster_entries
  for each row execute function public.check_roster_size();

-- Invitations d'un capitaine vers un joueur
create table public.team_invitations (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams (id) on delete cascade,
  season_id   uuid not null references public.seasons (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  invited_by  uuid references public.profiles (id) on delete set null,
  status      public.invitation_status not null default 'pending',
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);

create unique index one_pending_invite
  on public.team_invitations (team_id, profile_id)
  where status = 'pending';

-- ---------------------------------------------------------------------
-- Matchs
-- ---------------------------------------------------------------------
create table public.matches (
  id                uuid primary key default gen_random_uuid(),
  season_id         uuid not null references public.seasons (id) on delete cascade,
  division_id       uuid references public.divisions (id) on delete set null,
  phase             public.match_phase not null,
  round             int not null check (round > 0),       -- ronde suisse / journée / tour
  bracket_slot      text,                                  -- ex. 'SF1', 'SF2', 'F', 'BAR-D1D2'
  best_of           int not null check (best_of in (1, 3, 5)),
  team_a_id         uuid references public.teams (id) on delete set null,
  team_b_id         uuid references public.teams (id) on delete set null,
  scheduled_at      timestamptz,
  status            public.match_status not null default 'scheduled',
  score_a           int check (score_a >= 0),
  score_b           int check (score_b >= 0),
  winner_id         uuid references public.teams (id) on delete set null,
  forfeit_team_id   uuid references public.teams (id) on delete set null,
  discord_thread_id text,
  is_casted         boolean not null default false,
  caster_name       text,
  stream_url        text,
  confirmed_at      timestamptz,
  created_at        timestamptz not null default now(),
  check (team_a_id is null or team_b_id is null or team_a_id <> team_b_id),
  -- Un résultat officiel doit être cohérent avec le format (ex. Bo3 → 2 manches gagnantes)
  check (
    status not in ('confirmed', 'forfeit')
    or (
      score_a is not null and score_b is not null and winner_id is not null
      and greatest(score_a, score_b) = (best_of / 2) + 1
      and least(score_a, score_b) < (best_of / 2) + 1
    )
  )
);

create index matches_season_phase on public.matches (season_id, phase, round);
create index matches_division     on public.matches (division_id);
create index matches_schedule     on public.matches (scheduled_at);

-- Check-in des équipes avant un match
create table public.match_checkins (
  match_id      uuid not null references public.matches (id) on delete cascade,
  team_id       uuid not null references public.teams (id) on delete cascade,
  checked_by    uuid references public.profiles (id) on delete set null,
  checked_at    timestamptz not null default now(),
  primary key (match_id, team_id)
);

-- Manches d'un match (résultat du /tirage + score de la manche)
create table public.games (
  id                  uuid primary key default gen_random_uuid(),
  match_id            uuid not null references public.matches (id) on delete cascade,
  game_number         int not null check (game_number between 1 and 5),
  map                 text not null,
  bot_bans            text[] not null default '{}',   -- les 2 champions tirés par le bot
  first_ban_team_id   uuid references public.teams (id) on delete set null,  -- « équipe A »
  winner_team_id      uuid references public.teams (id) on delete set null,
  capture_points_a    int check (capture_points_a between 0 and 4),
  capture_points_b    int check (capture_points_b between 0 and 4),
  created_at          timestamptz not null default now(),
  unique (match_id, game_number)
);

-- Une map déjà jouée dans la série ne peut pas ressortir
create unique index games_unique_map_per_match on public.games (match_id, lower(map));

-- Draft in-game de chaque manche (bans et picks) : la base des stats champions
create table public.game_draft (
  id           uuid primary key default gen_random_uuid(),
  game_id      uuid not null references public.games (id) on delete cascade,
  team_id      uuid not null references public.teams (id) on delete cascade,
  action       public.draft_action not null,
  pick_order   int not null check (pick_order between 1 and 10),
  champion     text not null,
  profile_id   uuid references public.profiles (id) on delete set null,   -- joueur (pour les picks)
  role         public.player_role,
  unique (game_id, action, pick_order)
);

create index game_draft_champion on public.game_draft (lower(champion));

-- Déclarations de score : le capitaine gagnant déclare, l'adversaire confirme
create table public.match_reports (
  id              uuid primary key default gen_random_uuid(),
  match_id        uuid not null references public.matches (id) on delete cascade,
  reported_by     uuid references public.profiles (id) on delete set null,
  reporting_team  uuid not null references public.teams (id) on delete cascade,
  score_a         int not null check (score_a >= 0),
  score_b         int not null check (score_b >= 0),
  screenshots     text[] not null default '{}',     -- une capture par manche
  status          public.report_status not null default 'pending',
  answered_by     uuid references public.profiles (id) on delete set null,
  answered_at     timestamptz,
  created_at      timestamptz not null default now()
);

create unique index one_pending_report
  on public.match_reports (match_id)
  where status = 'pending';

-- Tickets de litige (traités par les admins)
create table public.tickets (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid references public.matches (id) on delete set null,
  opened_by     uuid references public.profiles (id) on delete set null,
  reason        text not null,
  status        public.ticket_status not null default 'open',
  resolved_by   uuid references public.profiles (id) on delete set null,
  resolution    text,
  discord_channel_id text,
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz
);

-- ---------------------------------------------------------------------
-- Recrutement (LFT / LFP) et notifications
-- ---------------------------------------------------------------------
create table public.recruitment_posts (
  id            uuid primary key default gen_random_uuid(),
  type          public.recruitment_type not null,
  author_id     uuid not null references public.profiles (id) on delete cascade,
  team_id       uuid references public.teams (id) on delete cascade,   -- obligatoire pour 'lfp'
  role          public.player_role,
  target_tier   int,                                  -- null = « Non classé »
  region        public.region not null default 'EU',
  availability  text,
  description   text check (char_length(description) <= 2000),
  contact       text,
  twitch_url    text,
  status        public.post_status not null default 'open',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (type <> 'lfp' or team_id is not null)
);

create index recruitment_open on public.recruitment_posts (type, status, created_at desc);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  type        text not null,          -- 'invitation', 'contact', 'match_report', ...
  payload     jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index notifications_unread on public.notifications (profile_id, created_at desc) where read_at is null;

-- ---------------------------------------------------------------------
-- Classement de la phase de division
-- Points : victoire 3, défaite 0, forfait 0 (enregistré 0-2).
-- Les départages (confrontation directe, différence de manches,
-- différence de points de capture) se font dans le code à partir
-- de ces colonnes.
-- ---------------------------------------------------------------------
create or replace view public.division_standings
as
with results as (
  select m.season_id, m.division_id, m.team_a_id as team_id,
         m.score_a as games_won, m.score_b as games_lost,
         (m.winner_id = m.team_a_id) as won, m.id as match_id
  from public.matches m
  where m.phase = 'division' and m.status in ('confirmed', 'forfeit')
  union all
  select m.season_id, m.division_id, m.team_b_id,
         m.score_b, m.score_a,
         (m.winner_id = m.team_b_id), m.id
  from public.matches m
  where m.phase = 'division' and m.status in ('confirmed', 'forfeit')
),
caps as (
  select g.match_id, m.team_a_id as team_id,
         sum(coalesce(g.capture_points_a, 0) - coalesce(g.capture_points_b, 0)) as cap_diff
  from public.games g join public.matches m on m.id = g.match_id
  group by g.match_id, m.team_a_id
  union all
  select g.match_id, m.team_b_id,
         sum(coalesce(g.capture_points_b, 0) - coalesce(g.capture_points_a, 0))
  from public.games g join public.matches m on m.id = g.match_id
  group by g.match_id, m.team_b_id
)
select
  st.season_id,
  st.division_id,
  st.team_id,
  t.name  as team_name,
  t.tag   as team_tag,
  count(r.match_id)::int                                   as played,
  count(*) filter (where r.won)::int                       as wins,
  count(*) filter (where r.won is false)::int              as losses,
  (3 * count(*) filter (where r.won))::int                 as points,
  coalesce(sum(r.games_won), 0)::int                       as games_won,
  coalesce(sum(r.games_lost), 0)::int                      as games_lost,
  coalesce(sum(r.games_won) - sum(r.games_lost), 0)::int   as game_diff,
  coalesce(sum(c.cap_diff), 0)::int                        as capture_diff
from public.season_teams st
join public.teams t on t.id = st.team_id
left join results r
  on r.team_id = st.team_id and r.season_id = st.season_id and r.division_id = st.division_id
left join caps c
  on c.match_id = r.match_id and c.team_id = st.team_id
where st.division_id is not null
group by st.season_id, st.division_id, st.team_id, t.name, t.tag;

-- Stats champions (bans, picks, victoires) sur toutes les manches
create or replace view public.champion_stats
as
select
  m.season_id,
  d.champion,
  count(*) filter (where d.action = 'ban')::int  as bans,
  count(*) filter (where d.action = 'pick')::int as picks,
  count(*) filter (where d.action = 'pick' and g.winner_team_id = d.team_id)::int as pick_wins
from public.game_draft d
join public.games g   on g.id = d.game_id
join public.matches m on m.id = g.match_id
group by m.season_id, d.champion;

-- ---------------------------------------------------------------------
-- updated_at automatique
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch     before update on public.profiles          for each row execute function public.touch_updated_at();
create trigger recruitment_touch  before update on public.recruitment_posts for each row execute function public.touch_updated_at();
