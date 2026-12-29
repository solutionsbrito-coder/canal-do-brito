import type { DailyGame } from "@/hooks/useDailyGames";
import { sportLabelFor } from "@/lib/gameUtils";
import { matchesTeamNickname } from "@/lib/teamNicknames";
import { detectedSport } from "@/components/agenda/public/highlightsCuration";

/**
 * Busca da agenda pública (Lote B): o mesmo critério vale para o dia
 * selecionado e para os outros dias publicados, para o cliente não
 * receber "não encontrado" de um jogo que é amanhã.
 */

export const normalizeSearchText = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export interface GameChannelSearchInfo {
  keys: Set<string>;
  text: string;
}

/**
 * Um jogo casa com a busca por time/competição/esporte (sem acento),
 * apelido de time (Mengão, Verdão…) ou canal (nome, alias "PFC",
 * chave compacta "espn2"). `channelKey` é a chave do canal buscado,
 * resolvida pelo chamador com os mapeamentos cadastrados.
 */
export function gameMatchesSearch(
  game: DailyGame,
  query: string,
  channelInfo?: GameChannelSearchInfo,
  channelKey = "",
): boolean {
  const q = normalizeSearchText(query);
  if (!q) return true;
  const sport = detectedSport(game);
  const hay = normalizeSearchText(
    [
      game.home_team,
      game.away_team,
      game.competition,
      game.competition_detail,
      sportLabelFor(sport),
      sport,
    ]
      .filter(Boolean)
      .join(" "),
  );
  if (hay.includes(q)) return true;
  if (matchesTeamNickname(query, game.home_team, game.away_team)) return true;
  if (!channelInfo) return false;
  if (channelKey && channelInfo.keys.has(channelKey)) return true;
  if (channelInfo.text.includes(q)) return true;
  const qCompact = q.replace(/[^a-z0-9+]/g, "");
  if (qCompact.length >= 2 && [...channelInfo.keys].some((k) => k.includes(qCompact))) {
    return true;
  }
  return false;
}

export interface OtherDayMatches {
  date: string;
  games: DailyGame[];
}

/**
 * Agrupa os jogos que casam com a busca nos dias diferentes do
 * selecionado, na ordem dos dias informada. Dias sem resultado não
 * aparecem; busca vazia não procura em outros dias.
 */
export function findMatchesInOtherDays(
  gamesByDate: { date: string; games: DailyGame[] }[],
  selectedDate: string,
  query: string,
  channelInfoById: Map<string, GameChannelSearchInfo>,
  channelKey = "",
): OtherDayMatches[] {
  if (!normalizeSearchText(query)) return [];
  const out: OtherDayMatches[] = [];
  for (const { date, games } of gamesByDate) {
    if (date === selectedDate) continue;
    const matches = games.filter((g) =>
      gameMatchesSearch(g, query, channelInfoById.get(g.id), channelKey),
    );
    if (matches.length > 0) out.push({ date, games: matches });
  }
  return out;
}
