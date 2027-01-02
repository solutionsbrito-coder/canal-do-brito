-- =====================================================================
-- E4 — UNIQUE(tmdb_id) em featured_movies/featured_series
-- Registrada no repo em 01/01/2027 (PR do E4, autorização do dono).
-- NÃO aplicada em produção porque lá é no-op: as constraints já
-- existiam antes do baseline. Aplicação, se um dia feita, é manual
-- com autorização separada. Rollback: drop constraint nas duas
-- (remove proteção pré-existente — ver PLANO-E4.md).
--
-- ACHADO da preparação (01/01/2027): as constraints JÁ EXISTEM em
-- produção — nasceram fora do repo (era Lovable) e aparecem no
-- baseline 0000 (linhas 356/360):
--   featured_movies_tmdb_id_key UNIQUE (tmdb_id)
--   featured_series_tmdb_id_key UNIQUE (tmdb_id)
-- A leitura ao vivo de 01/01 não as viu (grade parafraseada); o
-- baseline, extraído de pg_constraint, é a fonte certa. Duplicatas
-- ao vivo: 0 nas duas tabelas. tmdb_id é NOT NULL nas duas, então
-- não há caso NULL a tratar nem índice parcial.
--
-- Por isso esta migration é IDEMPOTENTE e, em produção, um no-op:
-- registra no repo a garantia que já vale no banco e a recria se um
-- ambiente for montado sem ela. Rodar duas vezes é seguro.
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.featured_movies'::regclass
      and conname = 'featured_movies_tmdb_id_key'
  ) then
    alter table public.featured_movies
      add constraint featured_movies_tmdb_id_key unique (tmdb_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.featured_series'::regclass
      and conname = 'featured_series_tmdb_id_key'
  ) then
    alter table public.featured_series
      add constraint featured_series_tmdb_id_key unique (tmdb_id);
  end if;
end $$;
