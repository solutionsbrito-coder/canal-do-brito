import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { normalizeChannelName, isChannelFragment } from "@/components/public/channelLogos";
import { BUILTIN_CHANNEL_MAP } from "@/components/public/ChannelBadge";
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
};

const BUILTIN_NORMALIZED = new Set(
  Object.keys(BUILTIN_CHANNEL_MAP).map(normalizeChannelName)
);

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
    const items: DiscoveredChannel[] = [];
    if (rawChannels) {
      for (const [normalized, { name, count, countToday, count7d }] of rawChannels.entries()) {
        const mapping = mappings?.get(normalized);
        const isBuiltin = BUILTIN_NORMALIZED.has(normalized);
        const hasCustom = !!mapping?.custom_logo_url;
        // Logo personalizada que falhou ao carregar não conta como cobertura:
        // publicamente o badge cai para iniciais.
        const logoBroken =
          hasCustom && !!brokenLogoUrls?.has(mapping!.custom_logo_url!);
        const mappedToNone = !!mapping && mapping.logo_key === "none" && !hasCustom;
        // Um mapeamento com logo_key "none" sobrescreve o built-in e deixa o
        // canal sem logo — por isso conta como órfão mesmo sendo built-in.
        const hasLogo =
          !logoBroken &&
          (hasCustom || (!!mapping && mapping.logo_key !== "none") || (isBuiltin && !mappedToNone));
        const orphanReason: OrphanReason = hasLogo
          ? null
          : logoBroken
            ? "logo-broken"
            : mappedToNone
              ? "logo-none"
              : "no-mapping";
        items.push({
          name,
          normalized,
          count,
          countToday,
          count7d,
          mapping,
          isBuiltin,
          isOrphan: !hasLogo,
          orphanReason,
        });
      }
    }
    items.sort((a, b) => b.count - a.count);
    const orphans = items.filter((i) => i.isOrphan);
    const coverage = items.length
      ? Math.round(((items.length - orphans.length) / items.length) * 100)
      : 100;
    return {
      isLoading,
      refetch,
      all: items,
      orphans,
      mapped: items.filter((i) => !!i.mapping),
      builtin: items.filter((i) => i.isBuiltin && !i.mapping),
      coverage,
      topOrphans: orphans.slice(0, 5),
    };
  }, [rawChannels, mappings, isLoading, refetch, brokenLogoUrls]);
}
