import type { DailyGame } from "@/hooks/useDailyGames";
import { sortByEffectiveStart, type GameStatus } from "@/lib/gameUtils";
import { detectedSport } from "@/components/agenda/public/highlightsCuration";

const STATUS_RANK: Record<string, number> = { live: 0, soon: 1, upcoming: 2, ended: 3 };

/**
 * Agrupa por esporte e ordena cada seção pelo início EFETIVO
 * (dia esportivo): ao vivo primeiro, depois cronológico, encerrados
 * por último — e o jogo das 00:00 (fim do dia) fecha a seção, igual
 * à ordenação por horário. Antes a seção ordenava por game_time
 * cru e o 00:00 abria a lista.
 */
export function groupGamesBySport(
  games: DailyGame[],
  statusById?: Map<string, GameStatus>,
): Record<string, DailyGame[]> {
  const out: Record<string, DailyGame[]> = {};
  for (const g of games) {
    const key = detectedSport(g);
    if (!out[key]) out[key] = [];
    out[key].push(g);
  }
  for (const key of Object.keys(out)) {
    const byStart = sortByEffectiveStart(out[key]);
    if (!statusById) {
      out[key] = byStart;
      continue;
    }
    // sort estável: dentro do mesmo status, vale o início efetivo.
    out[key] = byStart.sort(
      (a, b) =>
        (STATUS_RANK[statusById.get(a.id) ?? "upcoming"] ?? 2) -
        (STATUS_RANK[statusById.get(b.id) ?? "upcoming"] ?? 2),
    );
  }
  return out;
}
