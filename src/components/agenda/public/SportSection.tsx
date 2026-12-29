import { Check, Plus } from "lucide-react";
import type { DailyGame } from "@/hooks/useDailyGames";
import { sportEmojiFor, sportLabelFor } from "@/lib/gameUtils";
import { useMeuCanal } from "@/hooks/useMeuCanal";
import { isSportFollowed } from "@/lib/meuCanal";
import { GamePremiumCard } from "./GamePremiumCard";
import { SectionHeader } from "./SectionHeader";

interface Props {
  sport: string;
  games: DailyGame[];
  /** Seção alvo do botão "Agora" (primeira com jogo ao vivo/próximo). */
  agoraTarget?: boolean;
  /** Ações nos cards (ontem é só leitura: sem sino/agenda). */
  showActions?: boolean;
}

export const SportSection = ({ sport, games, agoraTarget, showActions = true }: Props) => {
  const { prefs, toggleSport } = useMeuCanal();
  if (games.length === 0) return null;
  const label = sportLabelFor(sport);
  const followed = isSportFollowed(prefs, sport);
  return (
    <section
      className="mb-6 scroll-mt-[calc(var(--agenda-sticky-offset,54px)+8px)]"
      {...(agoraTarget ? { "data-agora-target": sport } : {})}
    >
      <SectionHeader
        emoji={sportEmojiFor(sport)}
        label={label}
        count={games.length}
        countClassName="text-white/65"
        action={
          showActions ? (
            <button
              type="button"
              onClick={() => toggleSport(sport)}
              aria-label={`${followed ? "Deixar de seguir" : "Seguir"} ${label}`}
              aria-pressed={followed}
              className={`inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-xs font-semibold transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                followed
                  ? "bg-primary/15 text-primary border border-primary/30"
                  : "text-white/70 border border-white/10 hover:text-white hover:bg-white/5"
              }`}
            >
              {followed ? (
                <Check className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden />
              )}
              {followed ? "Seguindo" : "Seguir"} {label}
            </button>
          ) : undefined
        }
      />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
        {games.map((g, i) => (
          <GamePremiumCard key={g.id} game={g} index={i} showActions={showActions} />
        ))}
      </div>
    </section>
  );
};
