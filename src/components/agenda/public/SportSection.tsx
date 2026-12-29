import type { DailyGame } from "@/hooks/useDailyGames";
import { SPORT_EMOJI, SPORT_LABEL, type SportType } from "@/lib/gameUtils";
import { GamePremiumCard } from "./GamePremiumCard";
import { SectionHeader } from "./SectionHeader";

interface Props {
  sport: SportType | string;
  games: DailyGame[];
  /** Seção alvo do botão "Agora" (primeira com jogo ao vivo/próximo). */
  agoraTarget?: boolean;
}

export const SportSection = ({ sport, games, agoraTarget }: Props) => {
  if (games.length === 0) return null;
  return (
    <section
      className="mb-6 scroll-mt-[calc(var(--agenda-sticky-offset,54px)+8px)]"
      {...(agoraTarget ? { "data-agora-target": sport } : {})}
    >
      <SectionHeader
        emoji={SPORT_EMOJI[sport as SportType] ?? "🏆"}
        label={SPORT_LABEL[sport as SportType] ?? sport}
        count={games.length}
        countClassName="text-white/35"
      />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {games.map((g, i) => (
          <GamePremiumCard key={g.id} game={g} index={i} showActions />
        ))}
      </div>
    </section>
  );
};
