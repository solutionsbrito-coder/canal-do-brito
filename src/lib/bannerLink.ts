/**
 * Destino do banner de campanha da home.
 *
 * Padrão: página Assinar (campanha Assinar/teste). O admin pode trocar
 * por outra rota interna ou por um link https (ex.: wa.me), mas nunca
 * por esquema perigoso: javascript:/data:/http: e URLs protocol-relative
 * (//host) são recusados na gravação e ignorados na exibição.
 */

export const DEFAULT_BANNER_LINK = "/assinar";

export type BannerLinkValidation =
  | { ok: true; normalized: string }
  | { ok: false; error: string };

const ERROR =
  "Link inválido: use uma rota interna (ex.: /assinar) ou um endereço https:// completo.";

export function validateBannerLink(value: string): BannerLinkValidation {
  const v = value.trim();
  if (!v) return { ok: true, normalized: DEFAULT_BANNER_LINK };
  // Espaços/controles/backslash no meio do destino são tentativa de
  // disfarçar esquema (ex.: "java\tscript:") — recusar sempre.
  if (/[\s\\\u0000-\u001f\u007f]/.test(v)) return { ok: false, error: ERROR };

  if (v.startsWith("/")) {
    // Rota interna: "/" sozinha ou "/algo"; "//host" é protocol-relative
    // (sai do site disfarçado de rota) e não entra.
    if (v === "/" || /^\/[^/]/.test(v)) return { ok: true, normalized: v };
    return { ok: false, error: ERROR };
  }

  try {
    const url = new URL(v);
    if (url.protocol === "https:" && url.hostname) {
      return { ok: true, normalized: url.toString() };
    }
  } catch {
    /* cai no erro abaixo */
  }
  return { ok: false, error: ERROR };
}

/** Destino seguro para renderizar: inválido/ausente cai no padrão. */
export function resolveBannerLink(value: string | null | undefined): string {
  if (!value) return DEFAULT_BANNER_LINK;
  const result = validateBannerLink(value);
  return result.ok ? result.normalized : DEFAULT_BANNER_LINK;
}

export function isExternalBannerLink(href: string): boolean {
  return href.startsWith("https://");
}
