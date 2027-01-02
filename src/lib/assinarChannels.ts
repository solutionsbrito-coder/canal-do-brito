import { normalizeChannelName, LOGO_REGISTRY } from "@/components/public/channelLogos";
import { resolveChannel } from "@/lib/channelResolver";
import type { ChannelMapping } from "@/hooks/useChannelMappings";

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

/**
 * Vitrine viva (lote 3, auditoria Assinar 02/01/2027): a logo de cada
 * tile passa a vir primeiro do resolver de canais (mappings do banco —
 * mesma fonte da agenda pública, cobertura 100%), e só depois das
 * fontes antigas (localLogo/default/favicon). O JSON `tv_channels`
 * continua definindo QUAIS canais o dono exibe (seleção da oferta),
 * mas não é mais fonte de logo: aposentar a seleção de vez exige o
 * dono confirmar o conjunto, porque os mappings são os canais da
 * agenda esportiva, não necessariamente a oferta da TV.
 */
export function enrichTilesWithResolver(
  tiles: AssinarChannelTile[],
  mappings: Map<string, ChannelMapping> | null | undefined,
): AssinarChannelTile[] {
  if (!mappings || mappings.size === 0) return tiles;
  return tiles.map((tileItem) => {
    const resolution = resolveChannel(tileItem.name, mappings);
    const mapping = resolution.mapping;
    if (!mapping) return tileItem;
    const registryLogo =
      mapping.logo_key && mapping.logo_key !== "none"
        ? LOGO_REGISTRY[mapping.logo_key]?.src
        : undefined;
    const resolverLogo = mapping.custom_logo_url?.trim() || registryLogo || "";
    if (!resolverLogo) return tileItem;
    return {
      name: tileItem.name,
      logo: resolverLogo,
      // Se a logo do resolver falhar, cai para a fonte anterior do tile.
      fallbackLogo: tileItem.logo || tileItem.fallbackLogo || "",
    };
  });
}

/** Busca da grade: sem acento/caixa/espaço ("caze" acha "CazéTV"). */
export function filterAssinarTiles<T extends { name: string }>(
  tiles: T[],
  query: string,
): T[] {
  const q = normalizeChannelName(query);
  if (!q) return tiles;
  return tiles.filter((t) => normalizeChannelName(t.name).includes(q));
}
