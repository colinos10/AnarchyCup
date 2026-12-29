-- =====================================================================
-- Anarchy Cup : rang classé des joueurs (déclaré par le joueur, vérifié par un admin)
-- =====================================================================
alter table public.profiles add column if not exists rank_current text;
alter table public.profiles add column if not exists rank_best text;
alter table public.profiles add column if not exists rank_proof_url text;
alter table public.profiles add column if not exists rank_updated_at timestamptz;
alter table public.profiles add column if not exists rank_verified_at timestamptz;
alter table public.profiles add column if not exists rank_verified_by uuid references public.profiles (id) on delete set null;
