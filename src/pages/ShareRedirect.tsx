import { useEffect, useMemo } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { SLUG_TO_TAB, TAB_SLUGS } from "@/lib/utils";
import { track, storeAttribution } from "@/lib/analytics";

const CONTENT_RE = /^[a-z0-9-]{1,80}$/;

/**
 * Internal short-link redirector.
 * URL: /s/<slug>[?c=<tag>]  →  registers landing_with_utm + redirects to /<slug>
 * Keeps shared links short and clean while preserving CTR/engagement analytics.
 * A atribuição vai para a chave unificada de analytics.ts (storeAttribution);
 * antes ia para uma chave própria que ninguém lia e o funil subcontava.
 *
 * Slug especial "assinar" (lote 4): não é aba pública (PublicTab), é a
 * página de vendas /assinar. O link de apresentação do admin
 * (/s/assinar?c=apresentacao) cai aqui e é medido como
 * utm_campaign=share-assinar — resolvido em código, sem dado em produção.
 */
const ASSINAR_SLUG = "assinar";
export default function ShareRedirect() {
  const { slug = "" } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const rawContent = (params.get("c") ?? "").toLowerCase();
  const content = CONTENT_RE.test(rawContent) ? rawContent : null;

  const target = useMemo(() => {
    if (slug.toLowerCase() === ASSINAR_SLUG) return "/assinar";
    const tab = SLUG_TO_TAB[slug.toLowerCase()];
    if (!tab) return "/";
    // Preserva ?date=YYYY-MM-DD para o link abrir no dia certo (não em "Hoje").
    const date = params.get("date");
    const qs = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? `?date=${date}` : "";
    return `/${TAB_SLUGS[tab]}${qs}`;
  }, [slug, params]);

  useEffect(() => {
    const isAssinar = slug.toLowerCase() === ASSINAR_SLUG;
    const tab = SLUG_TO_TAB[slug.toLowerCase()];
    if (!tab && !isAssinar) {
      if (import.meta.env.DEV) console.warn(`[ShareRedirect] Unknown slug: "${slug}" — redirecting to /`);
      track("landing_with_unknown_slug", {
        slug,
        referrer: document.referrer || null,
        captured_at: new Date().toISOString(),
      });
      return;
    }
    // tab só é undefined no slug assinar (tratado acima); no ramo else existe.
    const tabSlug = isAssinar ? ASSINAR_SLUG : TAB_SLUGS[tab!];
    const utms = {
      utm_source: "whatsapp",
      utm_medium: "status",
      utm_campaign: `share-${tabSlug}`,
      utm_content: content,
    };
    const payload = {
      ...utms,
      tab: isAssinar ? ASSINAR_SLUG : tab,
      tab_slug: tabSlug,
      referrer: document.referrer || null,
      landing_path: `/${tabSlug}`,
      captured_at: new Date().toISOString(),
      via: "short-link",
    };
    storeAttribution(payload);
    track("landing_with_utm", payload);
  }, [slug, content]);

  return <Navigate to={target} replace />;
}
