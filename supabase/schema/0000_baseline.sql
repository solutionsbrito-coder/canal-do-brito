-- =====================================================================
-- Canal do Brito — baseline do schema (foto de 2027-01-01)
-- Gerado por extração somente-leitura (E1, Lote E). NÃO é migration
-- para aplicar em produção: é a foto fiel do banco nesta data, para
-- auditoria, rollback e recriação de ambiente. Mudanças novas entram
-- como migrations numeradas a partir daqui, aplicadas manualmente
-- com autorização do dono por item. Ver supabase/README.md.
-- =====================================================================

create schema if not exists extensions; -- schema das extensões no Supabase (unaccent etc.)

create extension if not exists pg_cron with schema pg_catalog;

create extension if not exists pg_net with schema extensions;

create extension if not exists pg_stat_statements with schema extensions;

create extension if not exists pgcrypto with schema extensions;

create extension if not exists supabase_vault with schema vault;

create extension if not exists unaccent with schema extensions;

create extension if not exists "uuid-ossp" with schema extensions;

create type public.app_role as enum ('admin', 'user');

create type public.banner_category as enum ('cover', 'football', 'basketball', 'ufc', 'other_sports', 'football_guide', 'athletics', 'motorsport', 'tennis', 'volleyball', 'futsal', 'boxing', 'mma', 'hockey', 'baseball', 'rugby', 'surf', 'cycling', 'swimming', 'golf', 'handball', 'esports');

create table public.analytics_events (
  id uuid default gen_random_uuid() not null,
  event text not null,
  user_id text,
  session_id text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  tab text,
  surface text,
  props jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.audit_logs (
  id uuid default gen_random_uuid() not null,
  action text not null,
  entity text not null,
  actor_id uuid,
  payload jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.banners (
  id uuid default gen_random_uuid() not null,
  image_url text not null,
  category banner_category default 'cover'::banner_category not null,
  title text,
  active boolean default true not null,
  sort_order integer default 0 not null,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  publish_at timestamp with time zone
);

create table public.channel_aliases (
  id uuid default gen_random_uuid() not null,
  mapping_id uuid not null,
  alias text not null,
  alias_normalized text not null,
  created_at timestamp with time zone default now() not null
);

create table public.channel_logo_mappings (
  id uuid default gen_random_uuid() not null,
  name text not null,
  name_normalized text not null,
  logo_key text default 'none'::text not null,
  short text,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  custom_logo_url text,
  light_chip boolean default false not null,
  sort_order integer default 0 not null,
  channel_type text default 'outro'::text not null,
  primary_color text
);

create table public.daily_banner (
  id uuid default gen_random_uuid() not null,
  image_url text not null,
  date date not null,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  sort_order integer default 0 not null,
  title text,
  link_url text
);

create table public.daily_games (
  id uuid default gen_random_uuid() not null,
  date date default CURRENT_DATE not null,
  home_team text not null,
  away_team text not null,
  competition text default ''::text not null,
  competition_detail text default ''::text,
  game_time time without time zone not null,
  channels text[] default '{}'::text[],
  is_live boolean default false not null,
  is_womens boolean default false not null,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  status_short text default 'NS'::text not null,
  elapsed_minutes integer,
  publish_at timestamp with time zone,
  sport_type text default 'football'::text not null,
  archived boolean default false not null,
  source text default 'manual'::text not null,
  external_id text,
  home_score integer,
  away_score integer,
  live_status text,
  live_updated_at timestamp with time zone,
  external_source text,
  external_sport text,
  api_status text,
  live_clock text,
  period text,
  broadcast_country text,
  last_api_sync_at timestamp with time zone,
  api_payload_summary jsonb
);

create table public.featured_movies (
  id uuid default gen_random_uuid() not null,
  tmdb_id integer not null,
  title text not null,
  poster_url text,
  overview text,
  rating numeric(3,1),
  year integer,
  genre text,
  added_by uuid,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  backdrop_url text,
  sort_order integer default 0 not null,
  available_in_catalog boolean default true not null,
  catalog_category text,
  internal_link text,
  featured boolean default false not null,
  leaves_at date
);

create table public.featured_series (
  id uuid default gen_random_uuid() not null,
  tmdb_id integer not null,
  title text not null,
  poster_url text,
  overview text,
  rating numeric(3,1),
  year integer,
  genre text,
  added_by uuid,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null,
  backdrop_url text,
  sort_order integer default 0 not null,
  available_in_catalog boolean default true not null,
  catalog_category text,
  internal_link text,
  featured boolean default false not null,
  leaves_at date
);

create table public.games (
  id uuid default gen_random_uuid() not null,
  date date default CURRENT_DATE not null,
  "time" time without time zone not null,
  home_team text not null,
  away_team text not null,
  home_logo text,
  away_logo text,
  competition text default ''::text not null,
  channel text,
  active boolean default true not null,
  created_at timestamp with time zone default now() not null
);

create table public.news_releases (
  id uuid default gen_random_uuid() not null,
  title text not null,
  content_type text default 'movie'::text not null,
  badge_type text default 'novidade'::text not null,
  image_url text,
  overview text,
  year integer,
  rating numeric,
  tmdb_id integer,
  active boolean default true not null,
  display_order integer default 0 not null,
  added_by uuid,
  created_at timestamp with time zone default now() not null,
  genres text,
  runtime integer,
  seasons integer,
  tagline text,
  backdrop_url text,
  publish_at timestamp with time zone,
  expires_at timestamp with time zone
);

create table public.push_delivery_log (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now() not null,
  endpoint text not null,
  game_id uuid not null,
  status text not null,
  detail text
);

create table public.push_subscriptions (
  id uuid default gen_random_uuid() not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  game_ids text[] default '{}'::text[] not null,
  created_at timestamp with time zone default now() not null,
  followed_teams text[] default '{}'::text[] not null,
  followed_sports text[] default '{}'::text[] not null,
  followed_competitions text[] default '{}'::text[] not null,
  segment_enabled boolean default false not null
);

create table public.schedule_publication_versions (
  id uuid default gen_random_uuid() not null,
  action text not null,
  dates text[] default '{}'::text[] not null,
  game_count integer default 0 not null,
  games jsonb default '[]'::jsonb not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null
);

create table public.settings (
  id uuid default gen_random_uuid() not null,
  key text not null,
  value text default ''::text not null,
  updated_at timestamp with time zone default now() not null,
  is_secret boolean default false not null
);

create table public.sportsapi_suggestions (
  id uuid default gen_random_uuid() not null,
  date date not null,
  external_id text not null,
  sport text not null,
  sport_type text default 'football'::text not null,
  title text,
  home_team text default ''::text not null,
  away_team text default ''::text not null,
  competition text default ''::text not null,
  competition_country text,
  start_time timestamp with time zone not null,
  game_time time without time zone not null,
  tv_networks jsonb default '[]'::jsonb not null,
  normalized_channels text[] default '{}'::text[] not null,
  broadcast_country text,
  api_status text,
  home_score integer,
  away_score integer,
  live_clock text,
  period text,
  status text default 'revisar'::text not null,
  review_status text default 'pending'::text not null,
  warnings jsonb default '[]'::jsonb not null,
  matched_game_id uuid,
  imported_game_id uuid,
  payload jsonb default '{}'::jsonb not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.sportsapi_sync_runs (
  id uuid default gen_random_uuid() not null,
  date date not null,
  kind text default 'fetch'::text not null,
  sports text[] default '{}'::text[] not null,
  total_found integer default 0 not null,
  total_with_transmission integer default 0 not null,
  total_ignored_no_transmission integer default 0 not null,
  total_ready integer default 0 not null,
  total_review integer default 0 not null,
  total_duplicates integer default 0 not null,
  total_updated integer default 0 not null,
  status text default 'ok'::text not null,
  error_message text,
  actor_id uuid,
  created_at timestamp with time zone default now() not null,
  requests_used integer default 0 not null,
  total_ignored_foreign integer default 0 not null
);

create table public.user_roles (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  role app_role not null
);

create table public.watch_progress (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  content_id text not null,
  content_type text not null,
  title text not null,
  poster_url text,
  backdrop_url text,
  rating numeric(3,1),
  year integer,
  genre text,
  overview text,
  progress_seconds integer default 0,
  duration_seconds integer default 3600,
  is_finished boolean default false,
  updated_at timestamp with time zone default now()
);

alter table public.analytics_events add constraint analytics_events_pkey PRIMARY KEY (id);

alter table public.audit_logs add constraint audit_logs_pkey PRIMARY KEY (id);

alter table public.banners add constraint banners_pkey PRIMARY KEY (id);

alter table public.channel_aliases add constraint channel_aliases_alias_normalized_key UNIQUE (alias_normalized);

alter table public.channel_aliases add constraint channel_aliases_pkey PRIMARY KEY (id);

alter table public.channel_logo_mappings add constraint channel_logo_mappings_channel_type_check CHECK ((channel_type = ANY (ARRAY['tv_aberta'::text, 'tv_fechada'::text, 'streaming'::text, 'youtube'::text, 'ppv'::text, 'outro'::text])));

alter table public.channel_logo_mappings add constraint channel_logo_mappings_name_normalized_key UNIQUE (name_normalized);

alter table public.channel_logo_mappings add constraint channel_logo_mappings_pkey PRIMARY KEY (id);

alter table public.channel_logo_mappings add constraint channel_logo_mappings_primary_color_check CHECK (((primary_color IS NULL) OR (primary_color ~* '^#[0-9a-f]{6}$'::text)));

alter table public.daily_banner add constraint daily_banner_date_key UNIQUE (date);

alter table public.daily_banner add constraint daily_banner_pkey PRIMARY KEY (id);

alter table public.daily_games add constraint daily_games_pkey PRIMARY KEY (id);

alter table public.featured_movies add constraint featured_movies_pkey PRIMARY KEY (id);

alter table public.featured_movies add constraint featured_movies_tmdb_id_key UNIQUE (tmdb_id);

alter table public.featured_series add constraint featured_series_pkey PRIMARY KEY (id);

alter table public.featured_series add constraint featured_series_tmdb_id_key UNIQUE (tmdb_id);

alter table public.games add constraint games_pkey PRIMARY KEY (id);

alter table public.news_releases add constraint news_releases_pkey PRIMARY KEY (id);

alter table public.push_delivery_log add constraint push_delivery_log_pkey PRIMARY KEY (id);

alter table public.push_delivery_log add constraint push_delivery_log_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'failed'::text, 'skipped'::text, 'expired'::text])));

alter table public.push_subscriptions add constraint push_subscriptions_endpoint_key UNIQUE (endpoint);

alter table public.push_subscriptions add constraint push_subscriptions_pkey PRIMARY KEY (id);

alter table public.schedule_publication_versions add constraint schedule_publication_versions_pkey PRIMARY KEY (id);

alter table public.settings add constraint settings_key_key UNIQUE (key);

alter table public.settings add constraint settings_key_unique UNIQUE (key);

alter table public.settings add constraint settings_pkey PRIMARY KEY (id);

alter table public.sportsapi_suggestions add constraint sportsapi_suggestions_external_id_sport_key UNIQUE (external_id, sport);

alter table public.sportsapi_suggestions add constraint sportsapi_suggestions_pkey PRIMARY KEY (id);

alter table public.sportsapi_sync_runs add constraint sportsapi_sync_runs_pkey PRIMARY KEY (id);

alter table public.user_roles add constraint user_roles_pkey PRIMARY KEY (id);

alter table public.user_roles add constraint user_roles_user_id_role_key UNIQUE (user_id, role);

alter table public.watch_progress add constraint watch_progress_content_type_check CHECK ((content_type = ANY (ARRAY['movie'::text, 'series'::text, 'tv'::text])));

alter table public.watch_progress add constraint watch_progress_pkey PRIMARY KEY (id);

alter table public.watch_progress add constraint watch_progress_user_id_content_id_key UNIQUE (user_id, content_id);

alter table public.channel_aliases add constraint channel_aliases_mapping_id_fkey FOREIGN KEY (mapping_id) REFERENCES channel_logo_mappings(id) ON DELETE CASCADE;

alter table public.featured_movies add constraint featured_movies_added_by_fkey FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE SET NULL;

alter table public.featured_series add constraint featured_series_added_by_fkey FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE SET NULL;

alter table public.user_roles add constraint user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.watch_progress add constraint watch_progress_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

create index if not exists audit_logs_action_idx ON public.audit_logs USING btree (action);

create index if not exists audit_logs_created_at_idx ON public.audit_logs USING btree (created_at DESC);

create index if not exists audit_logs_entity_action_idx ON public.audit_logs USING btree (entity, action);

create UNIQUE index if not exists daily_games_external_id_uidx ON public.daily_games USING btree (external_id) WHERE (external_id IS NOT NULL);

create index if not exists daily_games_external_idx ON public.daily_games USING btree (external_source, external_id) WHERE (external_id IS NOT NULL);

create index if not exists daily_games_listing_idx ON public.daily_games USING btree (date, active, archived);

create index if not exists daily_games_live_idx ON public.daily_games USING btree (date, live_status);

create UNIQUE index if not exists daily_games_natural_key_uidx ON public.daily_games USING btree (date, home_team, away_team, game_time);

create UNIQUE index if not exists daily_games_unique_event ON public.daily_games USING btree (date, lower(btrim(home_team)), lower(btrim(COALESCE(away_team, ''::text))), game_time, sport_type) WHERE (archived = false);

create index if not exists idx_analytics_events_campaign ON public.analytics_events USING btree (utm_campaign) WHERE (utm_campaign IS NOT NULL);

create index if not exists idx_analytics_events_event_created ON public.analytics_events USING btree (event, created_at DESC);

create index if not exists idx_analytics_events_user ON public.analytics_events USING btree (user_id);

create index if not exists idx_channel_aliases_mapping_id ON public.channel_aliases USING btree (mapping_id);

create index if not exists idx_channel_logo_mappings_normalized ON public.channel_logo_mappings USING btree (name_normalized) WHERE (active = true);

create index if not exists idx_channel_logo_mappings_sort_order ON public.channel_logo_mappings USING btree (sort_order, name);

create index if not exists idx_featured_movies_sort_order ON public.featured_movies USING btree (sort_order);

create index if not exists push_delivery_log_created_at_idx ON public.push_delivery_log USING btree (created_at);

create index if not exists push_delivery_log_pair_idx ON public.push_delivery_log USING btree (endpoint, game_id, status);

create index if not exists sportsapi_suggestions_date_idx ON public.sportsapi_suggestions USING btree (date, status);

create index if not exists sportsapi_sync_runs_date_idx ON public.sportsapi_sync_runs USING btree (date, created_at DESC);

create index if not exists sportsapi_sync_runs_kind_created_idx ON public.sportsapi_sync_runs USING btree (kind, created_at DESC);

create UNIQUE index if not exists uq_daily_games_match ON public.daily_games USING btree (date, lower(TRIM(BOTH FROM home_team)), lower(TRIM(BOTH FROM away_team)), game_time);

create index if not exists watch_progress_updated_at_idx ON public.watch_progress USING btree (updated_at DESC);

CREATE OR REPLACE FUNCTION public.add_push_game_id(_endpoint text, _game_id text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH upd AS (
    UPDATE public.push_subscriptions
    SET game_ids = array_append(game_ids, _game_id)
    WHERE endpoint = _endpoint AND NOT (_game_id = ANY(game_ids))
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM upd)
      OR EXISTS (
        SELECT 1 FROM public.push_subscriptions
        WHERE endpoint = _endpoint AND _game_id = ANY(game_ids)
      );
$function$
;

CREATE OR REPLACE FUNCTION public.check_alias_collision(_alias text, _exclude_mapping_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(collision_type text, mapping_id uuid, mapping_name text, conflicting_value text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$ DECLARE _norm text; BEGIN _norm := lower(regexp_replace(unaccent(coalesce(_alias, '')), '[^a-z0-9]+', '', 'g')); IF _norm = '' THEN RETURN; END IF; RETURN QUERY SELECT 'name'::text, m.id, m.name, m.name FROM public.channel_logo_mappings m WHERE m.name_normalized = _norm AND (_exclude_mapping_id IS NULL OR m.id <> _exclude_mapping_id) LIMIT 1; RETURN QUERY SELECT 'alias'::text, a.mapping_id, m.name, a.alias FROM public.channel_aliases a JOIN public.channel_logo_mappings m ON m.id = a.mapping_id WHERE a.alias_normalized = _norm AND (_exclude_mapping_id IS NULL OR a.mapping_id <> _exclude_mapping_id) LIMIT 1; END; $function$
;

CREATE OR REPLACE FUNCTION public.enforce_settings_secret_flag()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN IF NEW.key ~* '(secret|token|api[_-]?key|private[_-]?key|password|service[_-]?role|vapid[_-]?private)' THEN IF NEW.is_secret IS DISTINCT FROM true THEN RAISE EXCEPTION 'Setting key % must have is_secret = true', NEW.key; END IF; END IF; RETURN NEW; END; $function$
;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $function$
;

CREATE OR REPLACE FUNCTION public.limpar_push_orfaos()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
                                                    DECLARE
                                                      apagadas integer;
                                                      BEGIN
                                                        DELETE FROM public.push_subscriptions
                                                          WHERE (game_ids IS NULL OR array_length(game_ids, 1) IS NULL)
                                                              AND (followed_teams IS NULL OR array_length(followed_teams, 1) IS NULL)
                                                                  AND (followed_sports IS NULL OR array_length(followed_sports, 1) IS NULL)
                                                                      AND (followed_competitions IS NULL OR array_length(followed_competitions, 1) IS NULL)
                                                                          AND created_at < now() - interval '30 days';
                                                                            GET DIAGNOSTICS apagadas = ROW_COUNT;

                                                                              DELETE FROM public.push_delivery_log
                                                                                WHERE created_at < now() - interval '30 days';

                                                                                  RETURN apagadas;
                                                                                  END;
                                                                                  $function$
;

CREATE OR REPLACE FUNCTION public.log_content_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE _action text; _payload jsonb; _entity text := TG_TABLE_NAME; _old jsonb; _new jsonb; BEGIN IF TG_OP = 'INSERT' THEN _action := 'create'; _payload := to_jsonb(NEW); ELSIF TG_OP = 'UPDATE' THEN _old := to_jsonb(OLD); _new := to_jsonb(NEW); IF _old = _new THEN RETURN NEW; END IF; IF (_new ? 'active') AND (_old->'active') IS DISTINCT FROM (_new->'active') THEN _action := CASE WHEN (_new->>'active')::boolean THEN 'activate' ELSE 'deactivate' END; ELSE _action := 'update'; END IF; SELECT jsonb_build_object('id', _new->'id', 'changed', COALESCE(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)) FILTER (WHERE n.key IS NOT NULL), '{}'::jsonb)) INTO _payload FROM jsonb_each(_new) n LEFT JOIN jsonb_each(_old) o ON o.key = n.key WHERE o.value IS DISTINCT FROM n.value AND n.key NOT IN ('updated_at', 'live_updated_at', 'elapsed_minutes', 'last_api_sync_at'); IF _payload IS NULL OR (_payload->'changed') = '{}'::jsonb THEN RETURN NEW; END IF; ELSE _action := 'delete'; _payload := to_jsonb(OLD); END IF; IF _entity = 'settings' THEN IF (TG_OP = 'DELETE' AND OLD.is_secret) OR (TG_OP <> 'DELETE' AND NEW.is_secret) THEN _payload := jsonb_build_object('key', COALESCE(NEW.key, OLD.key), 'secret', true); END IF; END IF; INSERT INTO public.audit_logs (action, entity, actor_id, payload) VALUES (_action, _entity, auth.uid(), COALESCE(_payload, '{}'::jsonb)); IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW; END; $function$
;

CREATE OR REPLACE FUNCTION public.log_daily_games_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN INSERT INTO public.audit_logs (action, entity, actor_id, payload) VALUES (CASE WHEN OLD.source = 'manual' THEN 'delete_manual' ELSE 'delete_api' END, 'daily_games', auth.uid(), jsonb_build_object('id', OLD.id, 'date', OLD.date, 'home_team', OLD.home_team, 'away_team', OLD.away_team, 'game_time', OLD.game_time, 'sport_type', OLD.sport_type, 'source', OLD.source, 'channels', OLD.channels)); RETURN OLD; END; $function$
;

CREATE OR REPLACE FUNCTION public.merge_channel_mappings(_source_id uuid, _target_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$ DECLARE _src record; _tgt record; _updated integer := 0; BEGIN IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF; IF _source_id = _target_id THEN RAISE EXCEPTION 'source and target must differ'; END IF; SELECT * INTO _src FROM public.channel_logo_mappings WHERE id = _source_id; SELECT * INTO _tgt FROM public.channel_logo_mappings WHERE id = _target_id; IF _src IS NULL OR _tgt IS NULL THEN RAISE EXCEPTION 'mapping not found'; END IF; UPDATE public.channel_aliases a SET mapping_id = _target_id WHERE a.mapping_id = _source_id AND NOT EXISTS (SELECT 1 FROM public.channel_aliases b WHERE b.mapping_id = _target_id AND b.alias_normalized = a.alias_normalized); DELETE FROM public.channel_aliases WHERE mapping_id = _source_id; INSERT INTO public.channel_aliases (mapping_id, alias, alias_normalized) SELECT _target_id, _src.name, _src.name_normalized WHERE NOT EXISTS (SELECT 1 FROM public.channel_aliases WHERE mapping_id = _target_id AND alias_normalized = _src.name_normalized) AND _src.name_normalized <> _tgt.name_normalized; UPDATE public.daily_games g SET channels = (SELECT array_agg(DISTINCT CASE WHEN lower(regexp_replace(unaccent(c), '[^a-z0-9]+', '', 'gi')) = _src.name_normalized THEN _tgt.name ELSE c END) FROM unnest(g.channels) AS c) WHERE EXISTS (SELECT 1 FROM unnest(g.channels) AS c WHERE lower(regexp_replace(unaccent(c), '[^a-z0-9]+', '', 'gi')) = _src.name_normalized); GET DIAGNOSTICS _updated = ROW_COUNT; DELETE FROM public.channel_logo_mappings WHERE id = _source_id; INSERT INTO public.audit_logs (action, entity, actor_id, payload) VALUES ('merge', 'channel_logo_mappings', auth.uid(), jsonb_build_object('source', _src.name, 'target', _tgt.name, 'games_updated', _updated)); RETURN _updated; END; $function$
;

CREATE OR REPLACE FUNCTION public.remove_multiple_game_ids(_endpoint text, _ids text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE _id text; BEGIN UPDATE push_subscriptions SET game_ids = (SELECT COALESCE(array_agg(elem), '{}') FROM unnest(game_ids) AS elem WHERE elem != ALL(_ids)) WHERE endpoint = _endpoint; END; $function$
;

CREATE OR REPLACE FUNCTION public.remove_push_game_id(_endpoint text, _game_id text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH upd AS (
    UPDATE public.push_subscriptions
    SET game_ids = array_remove(game_ids, _game_id)
    WHERE endpoint = _endpoint AND _game_id = ANY(game_ids)
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM upd)
      OR EXISTS (
        SELECT 1 FROM public.push_subscriptions
        WHERE endpoint = _endpoint AND NOT (_game_id = ANY(game_ids))
      );
$function$
;

CREATE OR REPLACE FUNCTION public.reorder_channel_mappings(_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN RAISE EXCEPTION 'forbidden'; END IF; UPDATE public.channel_logo_mappings cm SET sort_order = sub.idx, updated_at = now() FROM (SELECT unnest(_ids) AS id, generate_subscripts(_ids, 1) - 1 AS idx) sub WHERE cm.id = sub.id; END; $function$
;

CREATE OR REPLACE FUNCTION public.restore_schedule_publication_version(_version_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v record;
  n integer := 0;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT * INTO v FROM public.schedule_publication_versions WHERE id = _version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'version not found';
  END IF;

  DELETE FROM public.daily_games
    WHERE date = ANY (v.dates::date[]) AND source = 'manual';

  INSERT INTO public.daily_games (
    date, game_time, home_team, away_team, competition, competition_detail,
    channels, sport_type, source, active, archived, status_short,
    home_score, away_score, is_live, is_womens, broadcast_country,
    external_id, external_source, external_sport, publish_at
  )
  SELECT
    (g->>'date')::date,
    (g->>'game_time')::time,
    g->>'home_team',
    g->>'away_team',
    COALESCE(g->>'competition', ''),
    g->>'competition_detail',
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(g->'channels', '[]'::jsonb))),
    COALESCE(g->>'sport_type', 'football'),
    'manual',
    COALESCE((g->>'active')::boolean, true),
    COALESCE((g->>'archived')::boolean, false),
    COALESCE(g->>'status_short', ''),
    (g->>'home_score')::integer,
    (g->>'away_score')::integer,
    COALESCE((g->>'is_live')::boolean, false),
    COALESCE((g->>'is_womens')::boolean, false),
    g->>'broadcast_country',
    g->>'external_id',
    g->>'external_source',
    g->>'external_sport',
    (g->>'publish_at')::timestamptz
  FROM jsonb_array_elements(v.games) AS g;

  GET DIAGNOSTICS n = ROW_COUNT;

  INSERT INTO public.schedule_publication_versions (action, dates, game_count, games, created_by)
  VALUES ('restore', v.dates, n, v.games, auth.uid());

  RETURN n;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.transfer_push_game_ids(_old_endpoint text, _new_endpoint text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  old_ids text[];
  new_ids text[];
BEGIN
  IF _old_endpoint IS NULL OR char_length(_old_endpoint) < 10 OR char_length(_old_endpoint) > 2048 THEN
    RETURN false;
  END IF;
  IF _new_endpoint IS NULL OR char_length(_new_endpoint) < 10 OR char_length(_new_endpoint) > 2048 THEN
    RETURN false;
  END IF;
  IF _old_endpoint = _new_endpoint THEN
    RETURN true;
  END IF;

  SELECT game_ids INTO old_ids FROM public.push_subscriptions WHERE endpoint = _old_endpoint;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  SELECT game_ids INTO new_ids FROM public.push_subscriptions WHERE endpoint = _new_endpoint;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE public.push_subscriptions
  SET game_ids = ARRAY(
    SELECT DISTINCT unnest(COALESCE(new_ids, '{}'::text[]) || COALESCE(old_ids, '{}'::text[]))
  )
  WHERE endpoint = _new_endpoint;

  RETURN true;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$
;

CREATE OR REPLACE FUNCTION public.upsert_push_preferences(_endpoint text, _teams text[], _sports text[], _competitions text[], _enabled boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
                  BEGIN
                    IF _endpoint IS NULL OR char_length(_endpoint) < 10 OR char_length(_endpoint) > 2048 THEN
                        RETURN false;
                          END IF;

                            UPDATE public.push_subscriptions
                              SET followed_teams = COALESCE(_teams, '{}'::text[]),
                                    followed_sports = COALESCE(_sports, '{}'::text[]),
                                          followed_competitions = COALESCE(_competitions, '{}'::text[]),
                                                segment_enabled = COALESCE(_enabled, false)
                                                  WHERE endpoint = _endpoint;

                                                    RETURN FOUND;
                                                    END;
                                                    $function$
;

CREATE OR REPLACE FUNCTION public.upsert_push_subscription(_endpoint text, _p256dh text, _auth text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF _endpoint IS NULL OR char_length(_endpoint) < 10 OR char_length(_endpoint) > 2048 THEN RAISE EXCEPTION 'invalid endpoint'; END IF; IF _p256dh IS NULL OR char_length(_p256dh) < 10 OR char_length(_p256dh) > 512 THEN RAISE EXCEPTION 'invalid p256dh'; END IF; IF _auth IS NULL OR char_length(_auth) < 4 OR char_length(_auth) > 256 THEN RAISE EXCEPTION 'invalid auth'; END IF; INSERT INTO public.push_subscriptions (endpoint, p256dh, auth) VALUES (_endpoint, _p256dh, _auth) ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth; END; $function$
;

CREATE TRIGGER banners_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.banners FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER channel_logo_mappings_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.channel_logo_mappings FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER trg_channel_logo_mappings_updated_at BEFORE UPDATE ON public.channel_logo_mappings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER daily_banner_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.daily_banner FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER daily_games_change_audit AFTER INSERT OR UPDATE ON public.daily_games FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER daily_games_delete_audit AFTER DELETE ON public.daily_games FOR EACH ROW EXECUTE FUNCTION log_daily_games_delete();

CREATE TRIGGER featured_movies_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.featured_movies FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER featured_series_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.featured_series FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER news_releases_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.news_releases FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER enforce_settings_secret_flag_trg BEFORE INSERT OR UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION enforce_settings_secret_flag();

CREATE TRIGGER settings_change_audit AFTER INSERT OR UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER update_settings_updated_at BEFORE UPDATE ON public.settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER sportsapi_suggestions_change_audit AFTER INSERT OR DELETE OR UPDATE ON public.sportsapi_suggestions FOR EACH ROW EXECUTE FUNCTION log_content_change();

CREATE TRIGGER trg_sportsapi_suggestions_updated_at BEFORE UPDATE ON public.sportsapi_suggestions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

alter table public.analytics_events enable row level security;

alter table public.audit_logs enable row level security;

alter table public.banners enable row level security;

alter table public.channel_aliases enable row level security;

alter table public.channel_logo_mappings enable row level security;

alter table public.daily_banner enable row level security;

alter table public.daily_games enable row level security;

alter table public.featured_movies enable row level security;

alter table public.featured_series enable row level security;

alter table public.games enable row level security;

alter table public.news_releases enable row level security;

alter table public.push_delivery_log enable row level security;

alter table public.push_subscriptions enable row level security;

alter table public.schedule_publication_versions enable row level security;

alter table public.settings enable row level security;

alter table public.sportsapi_suggestions enable row level security;

alter table public.sportsapi_sync_runs enable row level security;

alter table public.user_roles enable row level security;

alter table public.watch_progress enable row level security;

create policy "Only admins can read analytics_events" on public.analytics_events as permissive for select to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Public can insert validated analytics_events" on public.analytics_events as permissive for insert to public with check (((event = ANY (ARRAY['landing_with_utm'::text, 'tab_view'::text, 'link_share'::text, 'content_card_click'::text])) AND (char_length(event) <= 64) AND ((surface IS NULL) OR (char_length(surface) <= 64)) AND ((tab IS NULL) OR (char_length(tab) <= 32)) AND ((utm_source IS NULL) OR (char_length(utm_source) <= 64)) AND ((utm_medium IS NULL) OR (char_length(utm_medium) <= 64)) AND ((utm_campaign IS NULL) OR (char_length(utm_campaign) <= 128)) AND ((utm_content IS NULL) OR (char_length(utm_content) <= 128)) AND ((utm_term IS NULL) OR (char_length(utm_term) <= 128)) AND ((user_id IS NULL) OR (char_length(user_id) <= 64)) AND ((session_id IS NULL) OR (char_length(session_id) <= 64)) AND (pg_column_size(props) <= 4096)));

create policy "Admins can read audit_logs" on public.audit_logs as permissive for select to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can delete banners" on public.banners as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert banners" on public.banners as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update banners" on public.banners as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read active banners" on public.banners as permissive for select to public using (true);

create policy "Admins can delete channel_aliases" on public.channel_aliases as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert channel_aliases" on public.channel_aliases as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update channel_aliases" on public.channel_aliases as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read channel_aliases" on public.channel_aliases as permissive for select to public using (true);

create policy "Admins can delete channel_logo_mappings" on public.channel_logo_mappings as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert channel_logo_mappings" on public.channel_logo_mappings as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update channel_logo_mappings" on public.channel_logo_mappings as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read channel_logo_mappings" on public.channel_logo_mappings as permissive for select to public using (true);

create policy "Admins can delete daily_banner" on public.daily_banner as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert daily_banner" on public.daily_banner as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update daily_banner" on public.daily_banner as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read daily_banner" on public.daily_banner as permissive for select to public using (true);

create policy "Admins can delete daily_games" on public.daily_games as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert daily_games" on public.daily_games as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update daily_games" on public.daily_games as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read daily_games" on public.daily_games as permissive for select to public using (true);

create policy "Admins can delete featured_movies" on public.featured_movies as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert featured_movies" on public.featured_movies as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update featured_movies" on public.featured_movies as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read featured_movies" on public.featured_movies as permissive for select to public using (true);

create policy "Admins can delete featured_series" on public.featured_series as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert featured_series" on public.featured_series as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update featured_series" on public.featured_series as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read featured_series" on public.featured_series as permissive for select to public using (true);

create policy "Admins can delete games" on public.games as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert games" on public.games as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update games" on public.games as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read games" on public.games as permissive for select to public using (true);

create policy "Admins can delete news_releases" on public.news_releases as permissive for delete to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert news_releases" on public.news_releases as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update news_releases" on public.news_releases as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anyone can read news_releases" on public.news_releases as permissive for select to public using (true);

create policy "Admins can read push delivery log" on public.push_delivery_log as permissive for select to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can read push_subscriptions" on public.push_subscriptions as permissive for select to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Public can insert valid push_subscriptions" on public.push_subscriptions as permissive for insert to public with check (((endpoint IS NOT NULL) AND ((char_length(endpoint) >= 10) AND (char_length(endpoint) <= 2048)) AND (p256dh IS NOT NULL) AND ((char_length(p256dh) >= 10) AND (char_length(p256dh) <= 512)) AND (auth IS NOT NULL) AND ((char_length(auth) >= 4) AND (char_length(auth) <= 256))));

create policy "Admins can insert schedule versions" on public.schedule_publication_versions as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can read schedule versions" on public.schedule_publication_versions as permissive for select to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can insert settings" on public.settings as permissive for insert to authenticated with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can update settings" on public.settings as permissive for update to authenticated using (has_role(auth.uid(), 'admin'::app_role));

create policy "Anon can read non-secret settings" on public.settings as permissive for select to anon using ((is_secret = false));

create policy "Authenticated can read non-secret settings" on public.settings as permissive for select to authenticated using (((is_secret = false) OR has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins manage sportsapi_suggestions" on public.sportsapi_suggestions as permissive for all to authenticated using (has_role(auth.uid(), 'admin'::app_role)) with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins manage sportsapi_sync_runs" on public.sportsapi_sync_runs as permissive for all to authenticated using (has_role(auth.uid(), 'admin'::app_role)) with check (has_role(auth.uid(), 'admin'::app_role));

create policy "Admins can read user_roles" on public.user_roles as permissive for select to authenticated using ((has_role(auth.uid(), 'admin'::app_role) OR (auth.uid() = user_id)));

create policy "Users can delete own watch_progress" on public.watch_progress as permissive for delete to authenticated using ((auth.uid() = user_id));

create policy "Users can insert own watch_progress" on public.watch_progress as permissive for insert to authenticated with check ((auth.uid() = user_id));

create policy "Users can read own watch_progress" on public.watch_progress as permissive for select to authenticated using ((auth.uid() = user_id));

create policy "Users can update own watch_progress" on public.watch_progress as permissive for update to authenticated using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));

grant delete, insert, references, select, trigger, truncate, update on table public.analytics_events to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.analytics_events to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.analytics_events to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.analytics_events to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.audit_logs to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.audit_logs to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.audit_logs to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.audit_logs to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.banners to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.banners to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.banners to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.banners to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_aliases to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_aliases to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_aliases to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_aliases to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_logo_mappings to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_logo_mappings to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_logo_mappings to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.channel_logo_mappings to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_banner to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_banner to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_banner to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_banner to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_games to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_games to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_games to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.daily_games to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_movies to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_movies to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_movies to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_movies to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_series to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_series to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_series to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.featured_series to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.games to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.games to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.games to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.games to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.news_releases to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.news_releases to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.news_releases to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.news_releases to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.push_delivery_log to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.push_delivery_log to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.push_delivery_log to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.push_delivery_log to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.push_subscriptions to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.push_subscriptions to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.push_subscriptions to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.push_subscriptions to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.schedule_publication_versions to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.schedule_publication_versions to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.schedule_publication_versions to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.schedule_publication_versions to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.settings to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.settings to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.settings to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.settings to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_suggestions to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_suggestions to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_suggestions to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_suggestions to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_sync_runs to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_sync_runs to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_sync_runs to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.sportsapi_sync_runs to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.user_roles to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.user_roles to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.user_roles to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.user_roles to service_role;

grant delete, insert, references, select, trigger, truncate, update on table public.watch_progress to anon;

grant delete, insert, references, select, trigger, truncate, update on table public.watch_progress to authenticated;

grant delete, insert, references, select, trigger, truncate, update on table public.watch_progress to postgres;

grant delete, insert, references, select, trigger, truncate, update on table public.watch_progress to service_role;

-- grants de public.add_push_game_id(_endpoint text, _game_id text): =X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.check_alias_collision(_alias text, _exclude_mapping_id uuid): postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.enforce_settings_secret_flag(): postgres=X/postgres, service_role=X/postgres

-- grants de public.has_role(_user_id uuid, _role app_role): postgres=X/postgres, service_role=X/postgres, authenticated=X/postgres

-- grants de public.limpar_push_orfaos(): postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.log_content_change(): postgres=X/postgres, service_role=X/postgres

-- grants de public.log_daily_games_delete(): postgres=X/postgres, service_role=X/postgres

-- grants de public.merge_channel_mappings(_source_id uuid, _target_id uuid): postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.remove_multiple_game_ids(_endpoint text, _ids text[]): postgres=X/postgres, service_role=X/postgres, anon=X/postgres, authenticated=X/postgres

-- grants de public.remove_push_game_id(_endpoint text, _game_id text): =X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.reorder_channel_mappings(_ids uuid[]): postgres=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.restore_schedule_publication_version(_version_id uuid): =X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.transfer_push_game_ids(_old_endpoint text, _new_endpoint text): =X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.update_updated_at_column(): postgres=X/postgres, service_role=X/postgres

-- grants de public.upsert_push_preferences(_endpoint text, _teams text[], _sports text[], _competitions text[], _enabled boolean): =X/postgres, postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- grants de public.upsert_push_subscription(_endpoint text, _p256dh text, _auth text): postgres=X/postgres, anon=X/postgres, authenticated=X/postgres, service_role=X/postgres

-- ---------------------------------------------------------------------
-- Storage e cron (foto da mesma data; comandos de job com cara de
-- segredo foram mascarados na extração — ver supabase/README.md)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('banners', 'banners', 't', NULL, null) on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('channel-logos', 'channel-logos', 't', NULL, null) on conflict (id) do nothing;

create policy "Admins can delete banner files" on storage.objects as permissive for delete to authenticated using (((bucket_id = 'banners'::text) AND has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins can delete channel-logos" on storage.objects as permissive for delete to authenticated using (((bucket_id = 'channel-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins can insert channel-logos" on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'channel-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins can update banner files" on storage.objects as permissive for update to authenticated using (((bucket_id = 'banners'::text) AND has_role(auth.uid(), 'admin'::app_role))) with check (((bucket_id = 'banners'::text) AND has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins can update channel-logos" on storage.objects as permissive for update to authenticated using (((bucket_id = 'channel-logos'::text) AND has_role(auth.uid(), 'admin'::app_role)));

create policy "Admins can upload banner files" on storage.objects as permissive for insert to authenticated with check (((bucket_id = 'banners'::text) AND has_role(auth.uid(), 'admin'::app_role)));

-- cron job 'activate-scheduled-every-15-min' (*/15 * * * *, ativo=t): command MASCARADO na extração (contém referência externa/segredo); recriar manualmente a partir do painel

select cron.schedule('limpar-push-orfaos-diario', '0 6 * * *', 'SELECT public.limpar_push_orfaos()');

select cron.schedule('news-releases-activate-every-15-min', '*/15 * * * *', 'update public.news_releases set active = true, publish_at = null where publish_at is not null and publish_at <= now() and active = false');

select cron.schedule('news-releases-expire-every-15-min', '*/15 * * * *', 'update public.news_releases set active = false where expires_at is not null and expires_at <= now() and active = true');

-- cron job 'send-push-notifications-every-5-min' (*/5 * * * *, ativo=t): command MASCARADO na extração (contém referência externa/segredo); recriar manualmente a partir do painel
