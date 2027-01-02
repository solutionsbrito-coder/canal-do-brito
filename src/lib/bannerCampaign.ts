/**
 * Regras puras da campanha da home (banners categoria "Capa").
 * Ficam fora do hook para a prévia do admin e os testes usarem a
 * mesma regra sem depender da camada de dados.
 */

export interface CampaignBannerLike {
  category: string;
  active: boolean;
  publish_at: string | null;
  expires_at: string | null;
  sort_order: number;
}

/** Ativo e dentro do período (publish_at <= agora < expires_at). */
export function isBannerVisibleNow(
  banner: Pick<CampaignBannerLike, "active" | "publish_at" | "expires_at">,
  now: number = Date.now(),
): boolean {
  if (!banner.active) return false;
  if (banner.publish_at && new Date(banner.publish_at).getTime() > now) return false;
  if (banner.expires_at && new Date(banner.expires_at).getTime() <= now) return false;
  return true;
}

/**
 * Campanha da home: só a categoria "cover" (Capa) aparece ao público,
 * ativa e dentro do período, na ordem definida no admin. As demais
 * categorias continuam sem superfície pública (um destino só).
 */
export function selectHomeCampaignBanners<T extends CampaignBannerLike>(
  banners: T[] | undefined,
  now: number = Date.now(),
): T[] {
  return (banners ?? [])
    .filter((b) => b.category === "cover" && isBannerVisibleNow(b, now))
    .sort((a, b) => a.sort_order - b.sort_order);
}
