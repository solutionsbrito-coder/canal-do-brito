import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeChannelName, isChannelFragment } from "@/components/public/channelLogos";
import { builtinLogoKey } from "@/components/public/ChannelBadge";
import { resolveChannel, mappingHasLogo } from "@/lib/channelResolver";
import { getLocalDateString } from "@/lib/gameUtils";
import { useChannelMappings, type ChannelMapping } from "./useChannelMappings";

export type OrphanReason = "no-mapping" | "logo-none" | "logo-broken" | null;

export type DiscoveredChannel = {
  name: string;
  normalized: string;
  /** Jogos na janela de descoberta (90 dias). */
  count: number;
  /** Jogos hoje (data de programação, Brasília). */
  countToday: number;
  /** Jogos nos últimos 7 dias (inclui hoje). */
  count7d: number;
  mapping?: ChannelMapping;
  isBuiltin: boolean;
  isOrphan: boolean;
  /** Por que está sem logo: sem mapeamento, mapeado "sem logo" ou logo quebrada. */
  orphanReason?: OrphanReason;
  /** Grafias brutas dos jogos que resolveram para este canal. */
  variants?: string[];
};

/** Janela padrão de descoberta (dias). */
export const DISCOVERY_WINDOW_DAYS = 90;

type RawCounts = Map<
  string,
  { name: string; count: number; countToday: number; count7d: number }
>;

/**
 * Agrupa os canais dos jogos por nome normalizado, com contagens por
 * período (hoje / 7d / janela total) a partir da MESMA consulta.
 */
export function countDiscoveredChannels(
  rows: Array<{ channels: string[] | null; date?: string | null }>,
  today: string,
): RawCounts {
  const sevenDaysAgo = new Date(`${today}T12:00:00Z`);
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
  const weekStart = sevenDaysAgo.toISOString().slice(0, 10);

  const counts: RawCounts = new Map();
  for (const row of rows) {
    for (const ch of row.channels ?? []) {
      if (!ch || typeof ch !== "string") continue;
      const trimmed = ch.trim();
      if (!trimmed) continue;
      // Fragmentos de parênteses ("MG)", "PR") não são canais.
      if (isChannelFragment(trimmed)) continue;
      const norm = normalizeChannelName(trimmed);
      if (!norm) continue;
      const existing =
        counts.get(norm) ?? { name: trimmed, count: 0, countToday: 0, count7d: 0 };
      existing.count += 1;
      if (row.date === today) existing.countToday += 1;
      if (row.date && row.date >= weekStart && row.date <= today) existing.count7d += 1;
      counts.set(norm, existing);
    }
  }
  return counts;
}

export type DiscoveredSummary = {
  all: DiscoveredChannel[];
  orphans: DiscoveredChannel[];
  mapped: DiscoveredChannel[];
  builtin: DiscoveredChannel[];
  /** % de canais (distintos, já resolvidos) com logo. */
  coverage: number;
  /** % das aparições em jogos (janela) em canais com logo. */
  weightedCoverage: number;
  totalGames: number;
  coveredGames: number;
  topOrphans: DiscoveredChannel[];
};

/**
 * Descoberta pelo MESMO caminho do site público (Lote D, item 6).
 *
 * Antes, a detecção de órfãos comparava o nome normalizado cru com o
 * cadastro e com o conjunto exato de built-ins: "ESPN 2 HD", "PFC" (alias)
 * ou "YouTube CazéTV" apareciam como órfãos mesmo exibindo logo no site
 * (órfão falso) e a cobertura mentia para baixo.
 *
 * Agora cada grafia bruta passa por `resolveChannel` (nome oficial →
 * alias → sufixo HD/4K → regra canônica), as variantes do mesmo canal
 * somam num item só e "tem logo" segue a regra do badge público:
 * cadastro com logo (upload ou biblioteca) > logo embutida fuzzy;
 * cadastro "sem logo" suprime a embutida; upload quebrado cai para
 * iniciais, logo não conta como cobertura.
 */
export function buildDiscoveredChannels(
  rawChannels: RawCounts,
  mappings?: Map<string, ChannelMapping> | null,
  brokenLogoUrls?: ReadonlySet<string>,
): DiscoveredSummary {
  type Group = DiscoveredChannel & { topVariantCount: number };
  const groups = new Map<string, Group>();

  for (const [normalized, raw] of rawChannels.entries()) {
    const resolved = resolveChannel(raw.name, mappings);
    const key = resolved.key || normalized;
    const existing = groups.get(key);
    if (existing) {
      existing.count += raw.count;
      existing.countToday += raw.countToday;
      existing.count7d += raw.count7d;
      if (!existing.variants!.includes(raw.name)) existing.variants!.push(raw.name);
      // Desconhecido: exibe a grafia mais frequente nos jogos.
      if (!existing.mapping && resolved.status === "unknown" && raw.count > existing.topVariantCount) {
        existing.name = raw.name;
        existing.topVariantCount = raw.count;
      }
      continue;
    }

    const mapping = resolved.mapping;
    const displayName = resolved.name;
    const isBuiltin = !!builtinLogoKey(displayName);
    const hasCustom = !!mapping?.custom_logo_url;
    // Logo personalizada que falhou ao carregar não conta como cobertura:
    // publicamente o badge cai para iniciais (mesmo com logo_key definido,
    // o upload tem precedência no ChannelIcon).
    const logoBroken = hasCustom && !!brokenLogoUrls?.has(mapping!.custom_logo_url!);
    const hasLogo = mapping
      ? !logoBroken && mappingHasLogo(mapping)
      : isBuiltin;
    const orphanReason: OrphanReason = hasLogo
      ? null
      : logoBroken
        ? "logo-broken"
        : mapping
          ? "logo-none"
          : "no-mapping";

    groups.set(key, {
      name: displayName,
      normalized: key,
      count: raw.count,
      countToday: raw.countToday,
      count7d: raw.count7d,
      mapping,
      isBuiltin,
      isOrphan: !hasLogo,
      orphanReason,
      variants: [raw.name],
      topVariantCount: raw.count,
    });
  }

  const items: DiscoveredChannel[] = Array.from(groups.values()).map(
    ({ topVariantCount: _ignored, ...item }) => item,
  );
  items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const orphans = items.filter((i) => i.isOrphan);
  const totalGames = items.reduce((sum, i) => sum + i.count, 0);
  const coveredGames = items.reduce((sum, i) => sum + (i.isOrphan ? 0 : i.count), 0);
  const coverage = items.length
    ? Math.round(((items.length - orphans.length) / items.length) * 100)
    : 100;
  const weightedCoverage = totalGames
    ? Math.round((coveredGames / totalGames) * 100)
    : 100;
  return {
    all: items,
    orphans,
    mapped: items.filter((i) => !!i.mapping),
    builtin: items.filter((i) => i.isBuiltin && !i.mapping),
    coverage,
    weightedCoverage,
    totalGames,
    coveredGames,
    topOrphans: orphans.slice(0, 5),
  };
}

export function useDiscoveredChannels(
  windowDays: number = DISCOVERY_WINDOW_DAYS,
  brokenLogoUrls?: ReadonlySet<string>,
) {
  const { data: mappings } = useChannelMappings();

  const { data: rawChannels, isLoading, refetch } = useQuery({
    queryKey: ["discovered-channels", windowDays],
    staleTime: 60_000,
    queryFn: async () => {
      const since = new Date();
      since.setDate(since.getDate() - windowDays);
      const { data, error } = await supabase
        .from("daily_games")
        .select("channels, date")
        .gte("date", since.toISOString().slice(0, 10))
        .limit(5000);
      if (error) throw error;
      return countDiscoveredChannels(
        (data ?? []) as Array<{ channels: string[] | null; date?: string | null }>,
        getLocalDateString(),
      );
    },
  });

  return useMemo(() => {
    const summary = rawChannels
      ? buildDiscoveredChannels(rawChannels, mappings, brokenLogoUrls)
      : {
          all: [],
          orphans: [],
          mapped: [],
          builtin: [],
          coverage: 100,
          weightedCoverage: 100,
          totalGames: 0,
          coveredGames: 0,
          topOrphans: [],
        };
    return { isLoading, refetch, ...summary };
  }, [rawChannels, mappings, isLoading, refetch, brokenLogoUrls]);
}
