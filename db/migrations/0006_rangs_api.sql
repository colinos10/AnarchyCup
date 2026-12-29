-- =====================================================================
-- Anarchy Cup : rangs lus automatiquement dans l'API de Hi-Rez (si des clés sont configurées)
-- =====================================================================
alter table public.profiles add column if not exists rank_source text;            -- 'declared' ou 'api'
alter table public.profiles add column if not exists rank_tp int;                 -- points de rang (TP)
alter table public.profiles add column if not exists rank_synced_at timestamptz;  -- dernière lecture dans l'API
