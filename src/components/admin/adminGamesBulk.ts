import { normalizeChannelName } from "@/components/public/channelLogos";
import type { ChannelMapping } from "@/hooks/useChannelMappings";

/**
 * Lógica pura das ações em massa + autocomplete de canais da Programação.
 * Separada do componente para ser testável sem montar a tela inteira.
 */

export type BulkChannelMode = "add" | "replace";

export interface BulkGameLike {
  id: string;
  channels?: string[] | null;
  active?: boolean | null;
}

export interface BulkUpdate {
  id: string;
  updates: { channels?: string[]; active?: boolean };
}

const dedupeChannels = (channels: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of channels) {
    const name = raw.trim();
    if (!name) continue;
    const key = normalizeChannelName(name) || name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
};

/** Canais resultantes de adicionar ou substituir, sem duplicar (por nome normalizado). */
export function bulkChannelResult(
  current: readonly string[] | null | undefined,
  next: readonly string[],
  mode: BulkChannelMode,
): string[] {
  return mode === "replace" ? dedupeChannels(next) : dedupeChannels([...(current ?? []), ...next]);
}

/**
 * Updates por jogo para a ação em massa. Jogos cujo resultado seria igual
 * ao atual ficam fora (não escrevem à toa) — o chamador reporta quantos
 * realmente mudam.
 */
export function buildBulkChannelUpdates(
  games: BulkGameLike[],
  channels: readonly string[],
  mode: BulkChannelMode,
): BulkUpdate[] {
  const clean = dedupeChannels(channels);
  if (clean.length === 0) return [];
  const out: BulkUpdate[] = [];
  for (const g of games) {
    const result = bulkChannelResult(g.channels, clean, mode);
    const current = dedupeChannels(g.channels ?? []);
    if (result.join("|") !== current.join("|")) out.push({ id: g.id, updates: { channels: result } });
  }
  return out;
}

export function buildBulkActiveUpdates(games: BulkGameLike[], active: boolean): BulkUpdate[] {
  return games
    .filter((g) => !!g.active !== active)
    .map((g) => ({ id: g.id, updates: { active } }));
}

export interface BulkRunResult {
  okIds: string[];
  failed: { id: string; message: string }[];
}

/**
 * Executa os updates um a um pela mutação existente (Promise.allSettled):
 * falha parcial é reportada com os ids que falharam, nunca engolida.
 */
export async function runBulkUpdates(
  updates: BulkUpdate[],
  apply: (u: BulkUpdate) => Promise<unknown>,
): Promise<BulkRunResult> {
  const results = await Promise.allSettled(updates.map((u) => apply(u)));
  const okIds: string[] = [];
  const failed: { id: string; message: string }[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") okIds.push(updates[i].id);
    else {
      const err = r.reason as { message?: string } | undefined;
      failed.push({ id: updates[i].id, message: err?.message || "erro desconhecido" });
    }
  });
  return { okIds, failed };
}

export interface ChannelSuggestion {
  /** Nome oficial cadastrado — é o que entra no jogo. */
  name: string;
  /** Alias que casou com a busca, quando não foi o nome oficial. */
  matchedAlias?: string;
}

/**
 * Sugestões de canal a partir do Map de useChannelMappings (nome oficial e
 * aliases → mapping). Busca normalizada (sem acento/caixa/espaço): quem
 * começa com o termo vem primeiro; canais já escolhidos ficam fora.
 */
export function buildChannelSuggestions(
  mappings: Map<string, ChannelMapping> | null | undefined,
  query: string,
  excludeNames: readonly string[] = [],
  limit = 8,
): ChannelSuggestion[] {
  if (!mappings || mappings.size === 0) return [];
  const q = normalizeChannelName(query);
  const excluded = new Set(excludeNames.map((n) => normalizeChannelName(n)).filter(Boolean));

  const byOfficial = new Map<string, ChannelSuggestion & { rank: number }>();
  for (const [key, mapping] of mappings) {
    const officialKey = mapping.name_normalized || normalizeChannelName(mapping.name);
    if (excluded.has(officialKey)) continue;
    const isOfficialKey = key === officialKey;
    if (q && !key.includes(q) && !officialKey.includes(q)) continue;
    const rank = !q ? 2 : officialKey.startsWith(q) || key.startsWith(q) ? 0 : 1;
    const prev = byOfficial.get(officialKey);
    // Prefere o match pelo nome oficial; senão guarda o alias que casou.
    if (!prev || rank < prev.rank || (isOfficialKey && prev.matchedAlias)) {
      byOfficial.set(officialKey, {
        name: mapping.name,
        matchedAlias: isOfficialKey ? undefined : key,
        rank,
      });
    }
  }
  return [...byOfficial.values()]
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "pt-BR"))
    .slice(0, limit)
    .map(({ name, matchedAlias }) => ({ name, matchedAlias }));
}

/** Token sendo digitado numa lista separada por vírgula (o último). */
export function currentChannelToken(value: string): { token: string; prefix: string } {
  const idx = value.lastIndexOf(",");
  if (idx < 0) return { token: value.trim(), prefix: "" };
  return { token: value.slice(idx + 1).trim(), prefix: value.slice(0, idx + 1) };
}

/** Substitui o token atual pelo canal escolhido e deixa pronto o próximo. */
export function applyChannelSuggestion(value: string, name: string): string {
  const { prefix } = currentChannelToken(value);
  const head = prefix ? `${prefix} ` : "";
  return `${head}${name}, `;
}
