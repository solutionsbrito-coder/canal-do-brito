-- =====================================================================
-- E5 — Analytics: agregado diário + retenção em modo conferência
--      e saúde do cron legível
-- APLICADA em produção em 02/01/2027 (autorização do dono, janela A:
-- crus 180 dias + agregado permanente), em MODO CONFERÊNCIA: o job
-- analytics-agregar-diario (30 6 * * * UTC) roda com _delete=false —
-- agrega e confere, NÃO apaga nada. Primeira conferência em produção:
-- conference_ok=true, deleted=0, crus 1014 x agregado 1004
-- (diferença = eventos do dia corrente, ainda não fechado).
-- Ligar o delete é autorização própria do dono, depois da
-- conferência acumulada (ver PLANO-E5.md em e5-preparacao/).
-- Rollback: unschedule do job + drop das funções/tabela (o agregado
-- gravado se perde; o cru nunca é tocado pelo rollback).
--
-- O que esta migration cria:
--   1. Tabela public.analytics_daily (agregado permanente, dia em
--      America/Sao_Paulo, RLS leitura admin).
--   2. aggregate_analytics_day / run_analytics_retention (idempotente;
--      com _delete=true só apaga além da janela se o agregado
--      conferir com o cru — divergência barra tudo).
--   3. RPC cron_health() admin-only (security definer + has_role,
--      execute só authenticated; cron.job_run_details nunca exposto).
--   4. Job diário analytics-agregar-diario 06:30 UTC, SQL em-banco,
--      delete DESLIGADO.
-- Limitação honesta do agregado: visitantes/sessões únicos e
-- engajamento de coorte não se reconstroem somando dias; por isso o
-- cru fica 180 dias (cobre 90d + comparação do admin).
-- =====================================================================

create table if not exists public.analytics_daily (
  day          date   not null,  -- dia em America/Sao_Paulo (spDayKey do front)
  event        text   not null,
  utm_campaign text   not null default '',  -- '' = (direct)/sem campanha
  tab          text   not null default '',  -- '' = sem aba
  events       bigint not null,
  visitors     bigint not null,  -- distinct user_id no dia/grupo
  sessions     bigint not null,  -- distinct session_id no dia/grupo
  primary key (day, event, utm_campaign, tab)
);

alter table public.analytics_daily enable row level security;

drop policy if exists "Only admins can read analytics_daily" on public.analytics_daily;
create policy "Only admins can read analytics_daily"
  on public.analytics_daily as permissive for select to authenticated
  using (has_role(auth.uid(), 'admin'::app_role));

grant select on table public.analytics_daily to authenticated;
grant all on table public.analytics_daily to service_role;

-- 2. Agregar um dia (idempotente: apaga o agregado do dia e regrava) --
create or replace function public.aggregate_analytics_day(_day date)
returns bigint
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_total bigint;
begin
  -- Cron roda sem usuário (auth.uid() nulo); chamada logada exige admin.
  if auth.uid() is not null
     and not public.has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  delete from public.analytics_daily where day = _day;

  insert into public.analytics_daily
    (day, event, utm_campaign, tab, events, visitors, sessions)
  select _day,
         e.event,
         coalesce(e.utm_campaign, ''),
         coalesce(e.tab, ''),
         count(*),
         count(distinct nullif(e.user_id, '')),
         count(distinct nullif(e.session_id, ''))
    from public.analytics_events e
   where (e.created_at at time zone 'America/Sao_Paulo')::date = _day
   group by e.event, coalesce(e.utm_campaign, ''), coalesce(e.tab, '');

  select coalesce(sum(events), 0) into v_total
    from public.analytics_daily where day = _day;
  return v_total;
end;
$function$;

revoke all on function public.aggregate_analytics_day(date) from public;
revoke all on function public.aggregate_analytics_day(date) from anon;
grant execute on function public.aggregate_analytics_day(date) to authenticated;

-- 3. Retenção com conferência -----------------------------------------
-- Agrega os últimos 7 dias fechados (SP) e, se _delete, apaga crus
-- além da janela SOMENTE se o agregado conferir com o cru nos dias
-- que sairiam. Sem _delete, só agrega e reporta (modo conferência).
-- Backfill inicial: chamar aggregate_analytics_day por dia antigo uma
-- vez, ou run_analytics_retention com _backfill_days maior.
create or replace function public.run_analytics_retention(
  _raw_days integer default 180,
  _delete boolean default false,
  _backfill_days integer default 7
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_cutoff date;
  v_day date;
  v_raw_old bigint;
  v_agg_old bigint;
  v_deleted bigint := 0;
begin
  if auth.uid() is not null
     and not public.has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if _raw_days < 30 then
    raise exception 'raw window too small' using errcode = '22023';
  end if;

  -- Agrega dias fechados recentes (ontem para trás).
  for v_day in
    select generate_series(v_today - _backfill_days, v_today - 1,
                           interval '1 day')::date
  loop
    perform public.aggregate_analytics_day(v_day);
  end loop;

  v_cutoff := v_today - _raw_days;

  -- Conferência: cru além da janela × agregado dos mesmos dias.
  select count(*) into v_raw_old
    from public.analytics_events
   where (created_at at time zone 'America/Sao_Paulo')::date < v_cutoff;
  select coalesce(sum(events), 0) into v_agg_old
    from public.analytics_daily
   where day < v_cutoff;

  if _delete then
    if v_raw_old <> v_agg_old then
      raise exception
        'conference mismatch: raw % vs aggregated % before %; nothing deleted',
        v_raw_old, v_agg_old, v_cutoff using errcode = '55000';
    end if;
    delete from public.analytics_events
     where (created_at at time zone 'America/Sao_Paulo')::date < v_cutoff;
    get diagnostics v_deleted = row_count;
  end if;

  return jsonb_build_object(
    'today_sp', v_today,
    'cutoff_day', v_cutoff,
    'raw_days', _raw_days,
    'raw_beyond_window', v_raw_old,
    'aggregated_beyond_window', v_agg_old,
    'conference_ok', v_raw_old = v_agg_old,
    'deleted', v_deleted
  );
end;
$function$;

revoke all on function public.run_analytics_retention(integer, boolean, integer) from public;
revoke all on function public.run_analytics_retention(integer, boolean, integer) from anon;
grant execute on function public.run_analytics_retention(integer, boolean, integer) to authenticated;

-- 4. Saúde do cron (leitura admin-only) --------------------------------
-- Nunca expor cron.job_run_details ao anon: security definer +
-- has_role + execute só para authenticated, como o E3.
create or replace function public.cron_health()
returns table (
  jobname text,
  schedule text,
  active boolean,
  last_run timestamptz,
  last_status text,
  last_error text,
  minutes_since_last_run numeric
)
language plpgsql
security definer
set search_path to 'public', 'cron'
as $function$
begin
  if auth.uid() is null
     or not public.has_role(auth.uid(), 'admin'::app_role) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select j.jobname,
         j.schedule,
         j.active,
         d.start_time,
         d.status,
         case when d.status = 'failed'
              then left(coalesce(d.return_message, ''), 200) end,
         case when d.start_time is not null
              then round(extract(epoch from (now() - d.start_time)) / 60, 1)
         end
    from cron.job j
    left join lateral (
      select r.start_time, r.status, r.return_message
        from cron.job_run_details r
       where r.jobid = j.jobid
       order by r.start_time desc
       limit 1
    ) d on true
   order by j.jobname;
end;
$function$;

revoke all on function public.cron_health() from public;
revoke all on function public.cron_health() from anon;
grant execute on function public.cron_health() to authenticated;

-- 5. Job diário em modo conferência (delete DESLIGADO) -----------------
-- Ligar o delete depois = reagendar com _delete true, autorização
-- própria do dono após conferir conference_ok em produção.
select cron.schedule(
  'analytics-agregar-diario',
  '30 6 * * *',
  'SELECT public.run_analytics_retention(180, false, 7)'
);
