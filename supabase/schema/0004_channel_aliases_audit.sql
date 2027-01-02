-- =====================================================================
-- E6 — Histórico de canais: auditar channel_aliases
-- APLICADA em produção em 02/01/2027 (00:46–00:50 -03), trigger e
-- índice verificados após a aplicação. Rollback: drop trigger + índice
-- (registros ficam).
--
-- Achado do baseline E1: channel_logo_mappings JÁ tem trigger de
-- auditoria (channel_logo_mappings_change_audit -> log_content_change,
-- baseline linha 724) e merge_channel_mappings grava ação 'merge'
-- manualmente. O que NÃO era auditado é channel_aliases — justamente o
-- vínculo apelido->canal, o erro silencioso que o E6 rastreia.
--
-- Migration mínima: mesmo trigger/função das outras tabelas auditadas,
-- sem tabela nova. audit_logs já tem RLS admin-only para leitura.
-- Nenhum dado existente foi alterado; só apelidos mudados a partir da
-- aplicação passam a registrar.
--
-- Conferência na aplicação (02/01/2027): audit_logs com 3.078
-- registros desde 2026-10-26 (daily_games 2931, channel_logo_mappings
-- 55, news_releases 32, featured_movies 22, featured_series 19,
-- settings 19). Poda diária de audit_logs existe, mas nada havia sido
-- podado em ~68 dias — janela real da poda desconhecida; não tratar o
-- histórico como memória longa garantida.
-- =====================================================================

drop trigger if exists channel_aliases_change_audit
  on public.channel_aliases;
create trigger channel_aliases_change_audit
  after insert or delete or update on public.channel_aliases
  for each row execute function public.log_content_change();

-- Leitura do histórico por canal filtra entity + payload; índice
-- composto mantém a consulta barata mesmo com audit_logs crescendo
-- (daily_games/settings também gravam na mesma tabela).
create index if not exists audit_logs_entity_created_idx
  on public.audit_logs (entity, created_at desc);
