import { useEffect } from "react";

/**
 * Preview por rota dentro dos limites da SPA (Lote B): título,
 * descrição e tags OG/Twitter trocam conforme a rota pública aberta.
 * Não é SSR/pré-render (fila posterior) — robôs sem JS continuam
 * vendo o index.html, mas o compartilhamento a partir do navegador
 * e as abas do cliente mostram a rota certa. A og:image é própria
 * (domínio do Canal), não mais bucket de terceiro.
 */

export const SITE_ORIGIN = "https://canaldobrito.site";
export const OG_IMAGE_URL = `${SITE_ORIGIN}/canal_do_brito_logo.png`;

export interface RouteMeta {
  title: string;
  description: string;
  path: string;
}

export const ROUTE_META: Record<string, RouteMeta> = {
  programacao: {
    title: "Programação Esportiva de Hoje — Canal do Brito",
    description:
      "Que horas é o jogo e onde assistir: agenda esportiva de hoje e dos próximos dias, com canal de cada jogo, ao vivo e atualizado.",
    path: "/programacao",
  },
  "meus-jogos": {
    title: "Meus Jogos — Canal do Brito",
    description:
      "Os jogos dos times, esportes e competições que você segue no Canal do Brito, com lembrete antes de começar.",
    path: "/meus-jogos",
  },
  "filmes-e-series": {
    title: "Filmes e Séries — Canal do Brito",
    description:
      "Lançamentos e sugestões de filmes e séries no Canal do Brito: o que assistir hoje, com trailer e detalhes.",
    path: "/filmes-e-series",
  },
  assinar: {
    title: "Assinar — Canal do Brito",
    description:
      "Assine o Canal do Brito e assista à programação esportiva, filmes e séries em um só lugar.",
    path: "/assinar",
  },
};

export function metaForTab(tab: string): RouteMeta {
  return ROUTE_META[tab] ?? ROUTE_META.programacao;
}

function setMeta(selector: string, attr: string, value: string) {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
}

export function applyRouteMeta(meta: RouteMeta) {
  if (typeof document === "undefined") return;
  document.title = meta.title;
  setMeta('meta[name="description"]', "content", meta.description);
  setMeta('meta[property="og:title"]', "content", meta.title);
  setMeta('meta[property="og:description"]', "content", meta.description);
  setMeta('meta[property="og:url"]', "content", `${SITE_ORIGIN}${meta.path}`);
  setMeta('meta[property="og:image"]', "content", OG_IMAGE_URL);
  setMeta('meta[property="og:image:secure_url"]', "content", OG_IMAGE_URL);
  setMeta('meta[name="twitter:title"]', "content", meta.title);
  setMeta('meta[name="twitter:description"]', "content", meta.description);
  setMeta('meta[name="twitter:image"]', "content", OG_IMAGE_URL);
  setMeta('link[rel="canonical"]', "href", `${SITE_ORIGIN}${meta.path}`);
}

export function useRouteMeta(meta: RouteMeta) {
  useEffect(() => {
    applyRouteMeta(meta);
  }, [meta]);
}
