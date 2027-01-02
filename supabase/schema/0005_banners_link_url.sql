-- =====================================================================
-- Banners na home — destino do clique (link_url)
-- PREPARADA em 02/01/2027, NÃO aplicada. Aplicação exige autorização
-- separada do dono, ANTES do deploy do front que grava link_url
-- (ordem: merge -> esta migration -> deploy -> verificação).
--
-- Achado do baseline E1: public.banners tem imagem/categoria/título/
-- ativo/ordem/período (publish_at/expires_at), mas nenhum destino de
-- clique. A campanha da home precisa dele (padrão /assinar).
--
-- Migration mínima e idempotente: coluna nova anulável (linhas
-- existentes ficam null = destino padrão /assinar no front) + CHECK
-- que só aceita rota interna ou https:// — javascript:/data:/http: e
-- protocol-relative (//host) são recusados também no banco, não só
-- na tela. Nenhum dado existente é alterado.
--
-- Rollback (se um dia precisar):
--   alter table public.banners drop constraint if exists banners_link_url_seguro;
--   alter table public.banners drop column if exists link_url;
-- =====================================================================

alter table public.banners
  add column if not exists link_url text;

alter table public.banners
  drop constraint if exists banners_link_url_seguro;

alter table public.banners
  add constraint banners_link_url_seguro check (
    link_url is null
    or link_url = '/'
    or link_url ~ '^/[^/\s\\][^\s\\]*$'
    or link_url ~ '^https://[^\s\\]+$'
  );

comment on column public.banners.link_url is
  'Destino do clique do banner de campanha (home). Null = /assinar. Só rota interna ou https://.';
