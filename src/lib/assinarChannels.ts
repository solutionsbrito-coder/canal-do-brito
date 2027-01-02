import { normalizeChannelName } from "@/components/public/channelLogos";

/**
 * Contrato da lista "Canais & Streaming (Assinar)".
 *
 * O admin (Configurações) salva em `site_settings.tv_channels` um JSON de
 * itens `{ name, domain, localLogo }`. A página Assinar historicamente lia
 * `c.logo` e ignorava `domain`/`localLogo`, então qualquer canal fora dos
 * 12 defaults embutidos caía na logo da Globo — editar a lista não tinha
 * efeito. Este módulo centraliza a resolução, com compatibilidade:
 *
 * Ordem de resolução da logo de cada item:
 *  1. `logo`      — formato antigo (URL direta), se presente;
 *  2. `localLogo` — caminho/URL informado no admin (ex.: /channels/espn.svg);
 *  3. default embutido com o mesmo nome (comparação normalizada, sem
 *     acento/caixa/espaço — "cazetv" acha "CazéTV");
 *  4. favicon do `domain` (prometido no texto de ajuda do admin);
 *  5. sem logo ("") — a página mostra tile neutro com o nome do canal.
 *     Antes caía na logo da Globo: logo errada por design (auditoria
 *     Assinar 02/01/2027, lote 1).
 */

export type AssinarChannelInput = {
  name?: string;
  /** Formato antigo: URL direta da logo. */
  logo?: string;
  /** Formato atual do admin: caminho local ou URL da logo. */
  localLogo?: string;
  /** Domínio do canal; usado para buscar o favicon quando não há logo. */
  domain?: string;
};

export type AssinarChannelTile = {
  name: string;
  logo: string;
  /** Logo alternativa se a principal falhar ao carregar (ex.: caminho 404). */
  fallbackLogo: string;
};

export function domainFaviconUrl(domain: string): string {
  const clean = domain.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=128`;
}

/**
 * Resolve um item salvo no admin para o tile exibido na página Assinar.
 * Retorna null para itens sem nome.
 */
export function resolveAssinarChannel(
  input: AssinarChannelInput,
  defaults: ReadonlyArray<{ name: string; logo: string }>,
  fallbackLogo = "",
): AssinarChannelTile | null {
  const name = (input?.name ?? "").trim();
  if (!name) return null;

  const byName = defaults.find(
    (d) => normalizeChannelName(d.name) === normalizeChannelName(name),
  );
  const safeFallback = byName?.logo || fallbackLogo || "";

  const logo =
    input.logo?.trim() ||
    input.localLogo?.trim() ||
    byName?.logo ||
    (input.domain?.trim() ? domainFaviconUrl(input.domain) : "") ||
    fallbackLogo ||
    "";

  return { name, logo, fallbackLogo: safeFallback };
}

/**
 * Converte o JSON salvo em `tv_channels` na lista de tiles.
 * JSON inválido/vazio → defaults embutidos (comportamento anterior).
 */
export function parseAssinarChannels(
  raw: string | null | undefined,
  defaults: ReadonlyArray<{ name: string; logo: string }>,
  fallbackLogo = "",
): AssinarChannelTile[] {
  const defaultTiles = defaults.map((d) => ({
    name: d.name,
    logo: d.logo,
    fallbackLogo: d.logo,
  }));
  if (!raw) return defaultTiles;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length) {
      const mapped = parsed
        .map((c) => resolveAssinarChannel(c as AssinarChannelInput, defaults, fallbackLogo))
        .filter((c): c is AssinarChannelTile => !!c);
      if (mapped.length) return mapped;
    }
  } catch {
    /* JSON inválido: mantém os defaults */
  }
  return defaultTiles;
}
