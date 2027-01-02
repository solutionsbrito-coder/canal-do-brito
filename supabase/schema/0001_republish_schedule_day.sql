-- =====================================================================
-- E3 — Republicar atômico com snapshot prévio
-- APLICADO em produção em 01/01/2027 (SQL Editor, autorização expressa
-- do dono: "Aplica o SQL do E3 (arquivados saem, com snapshot)").
-- Verificação na aplicação: "Success. No rows returned"; função criada
-- security definer, execute só para authenticated (sem anon/public);
-- chamada sem login barrada com "not authorized" (42501), sem tocar
-- em dado nenhum. Este arquivo é o registro exato do SQL aplicado.
-- Rollback: drop function if exists
--   public.republish_schedule_day(date, jsonb);
-- (só depois de reverter o front, senão Republicar falha; snapshots
-- gravados em schedule_publication_versions ficam — são histórico.)
--
-- O que muda: cria UMA função nova. Nenhuma tabela, policy ou dado foi
-- alterado na aplicação. O front chama a RPC a partir do PR do E3.
--
-- Semântica (decisão do dono registrada acima):
--   snapshot do estado ANTERIOR do dia (todas as linhas da data,
--   incluindo arquivados, placares e qualquer source) ->
--   delete de todas as linhas da data (arquivados saem, como no
--   deleteByDate antigo) -> insert do payload. Tudo numa transação:
--   qualquer erro desfaz snapshot, delete e insert — o dia anterior
--   fica intacto. Restaurar a versão gravada
--   (restore_schedule_publication_version) volta o dia ao anterior.
-- =====================================================================

create or replace function public.republish_schedule_day(_date date, _games jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_prior jsonb;
  v_prior_count integer := 0;
  v_payload_count integer := 0;
  v_inserted integer := 0;
  v_version_id uuid;
begin
  -- Admin only, mesmo padrão do restore existente.
  if v_uid is null or not public.has_role(v_uid, 'admin'::app_role) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if _date is null then
    raise exception 'date is required' using errcode = '22004';
  end if;

  if _games is null or jsonb_typeof(_games) <> 'array'
     or jsonb_array_length(_games) = 0 then
    raise exception 'games payload must be a non-empty array'
      using errcode = '22023';
  end if;
  v_payload_count := jsonb_array_length(_games);

  -- Validação do payload ANTES de tocar no dia: campos obrigatórios
  -- e nenhuma linha de outra data (o front manda uma data por chamada).
  if exists (
    select 1
    from jsonb_array_elements(_games) as g
    where coalesce(btrim(g ->> 'home_team'), '') = ''
       or coalesce(btrim(g ->> 'away_team'), '') = ''
       or coalesce(btrim(g ->> 'game_time'), '') = ''
       or (g ? 'date' and (g ->> 'date')::date <> _date)
  ) then
    raise exception 'invalid game in payload (home_team, away_team, game_time and date must match)'
      using errcode = '22023';
  end if;

  -- Serializa republicações concorrentes da mesma data.
  perform pg_advisory_xact_lock(hashtext('republish_schedule_day:' || _date::text));

  -- 1. Snapshot PRÉVIO: estado anterior completo do dia.
  select coalesce(jsonb_agg(to_jsonb(g) order by g.game_time, g.home_team), '[]'::jsonb),
         count(*)
    into v_prior, v_prior_count
    from public.daily_games g
   where g.date = _date;

  insert into public.schedule_publication_versions
    (action, dates, game_count, games, created_by)
  values
    ('republish', array[_date::text], v_prior_count, v_prior, v_uid)
  returning id into v_version_id;

  -- 2. Delete do dia (mesma abrangência do deleteByDate atual:
  --    arquivados e placares saem, mas agora estão no snapshot).
  delete from public.daily_games where date = _date;

  -- 3. Insert do payload, com dedup intra-payload (mesma chave do
  --    índice daily_games_unique_event; mantém a primeira ocorrência,
  --    como o useInsertDailyGames faz hoje no front).
  insert into public.daily_games (
    date, game_time, home_team, away_team, competition, competition_detail,
    channels, sport_type, source, active, archived, status_short,
    is_live, is_womens, elapsed_minutes, publish_at
  )
  select
    _date,
    (g ->> 'game_time')::time,
    g ->> 'home_team',
    g ->> 'away_team',
    coalesce(g ->> 'competition', ''),
    g ->> 'competition_detail',
    array(select jsonb_array_elements_text(coalesce(g -> 'channels', '[]'::jsonb))),
    coalesce(nullif(g ->> 'sport_type', ''), 'football'),
    'manual',
    coalesce((g ->> 'active')::boolean, true),
    false,
    coalesce(nullif(g ->> 'status_short', ''), 'NS'),
    false,
    coalesce((g ->> 'is_womens')::boolean, false),
    null,
    (g ->> 'publish_at')::timestamptz
  from (
    select distinct on (
             lower(btrim(e.g ->> 'home_team')),
             lower(btrim(coalesce(e.g ->> 'away_team', ''))),
             (e.g ->> 'game_time')::time,
             coalesce(nullif(e.g ->> 'sport_type', ''), 'football')
           ) e.g
      from jsonb_array_elements(_games) with ordinality as e(g, ord)
     order by lower(btrim(e.g ->> 'home_team')),
              lower(btrim(coalesce(e.g ->> 'away_team', ''))),
              (e.g ->> 'game_time')::time,
              coalesce(nullif(e.g ->> 'sport_type', ''), 'football'),
              e.ord
  ) dedup(g);

  get diagnostics v_inserted = row_count;

  return jsonb_build_object(
    'version_id', v_version_id,
    'date', _date,
    'prior_count', v_prior_count,
    'inserted', v_inserted,
    'skipped_duplicates', v_payload_count - v_inserted
  );
end;
$function$;

-- Mais fechado que o restore atual (que tem execute para anon e se
-- protege só no has_role interno): aqui anon nem chama.
revoke all on function public.republish_schedule_day(date, jsonb) from public;
revoke all on function public.republish_schedule_day(date, jsonb) from anon;
grant execute on function public.republish_schedule_day(date, jsonb) to authenticated;
