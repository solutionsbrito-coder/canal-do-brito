import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { DailyGame } from "@/hooks/useDailyGames";
import type { GameStatus } from "@/lib/gameUtils";
import { getMinutesUntilStart, sortByEffectiveStart } from "@/lib/gameUtils";
import { GamePremiumCard } from "./GamePremiumCard";
import { SectionHeader } from "./SectionHeader";

interface Props {
  games: DailyGame[];
  /** Status calculado por jogo (quando ausente, agrupa por período do dia). */
  statusById?: Map<string, GameStatus>;
  /** Ações nos cards (ontem é só leitura). */
  showActions?: boolean;
  /**
   * Recolhe a faixa "Encerrados" atrás de um botão (fechada de início),
   * para os jogos que ainda vão acontecer aparecerem primeiro. Falso/
   * ausente = comportamento atual (tudo expandido).
   */
  collapseEnded?: boolean;
}

type Group = { key: string; label: string; emoji: string; hint?: string; games: DailyGame[] };

function periodOf(time: string): { key: string; label: string; emoji: string } {
  const h = parseInt(time.slice(0, 2), 10);
  if (h < 6) return { key: "madrugada", label: "Madrugada", emoji: "🌙" };
  if (h < 12) return { key: "manha", label: "Manhã", emoji: "🌅" };
  if (h < 18) return { key: "tarde", label: "Tarde", emoji: "☀️" };
  return { key: "noite", label: "Noite", emoji: "🌃" };
}

const SOON_WINDOW_MIN = 180;

/** Faixa por status: Agora → Próximos (até 3h) → Mais tarde → Encerrados. */
function bucketOf(g: DailyGame, status: GameStatus): { key: string; label: string; emoji: string; hint?: string } {
  if (status === "live") return { key: "now", label: "Agora", emoji: "🔴", hint: "ao vivo" };
  if (status === "ended") return { key: "ended", label: "Encerrados", emoji: "🏁" };
  const mins = getMinutesUntilStart(g.game_time, g.date) ?? 0;
  if (mins <= SOON_WINDOW_MIN) return { key: "next", label: "Próximos", emoji: "⏱️", hint: "nas próximas 3h" };
  return { key: "later", label: "Mais tarde", emoji: "🕒" };
}

const BUCKET_ORDER = ["now", "next", "later", "ended"];

/** Lista cronológica: ao vivo primeiro, depois do mais próximo ao mais distante. */
export const TimeSection = ({ games, statusById, showActions = true, collapseEnded = false }: Props) => {
  const [endedExpanded, setEndedExpanded] = useState(false);
  const groups = useMemo(() => {
    const out: Group[] = [];
    for (const g of games) {
      const status = statusById?.get(g.id);
      const b = status ? bucketOf(g, status) : periodOf(g.game_time);
      let grp = out.find((x) => x.key === b.key);
      if (!grp) {
        grp = { ...b, games: [] };
        out.push(grp);
      }
      grp.games.push(g);
    }
    // Ordena pelo instante efetivo (dia esportivo): só o jogo das 00:00
    // acontece no fim do dia e vai por último na lista.
    for (const grp of out) grp.games = sortByEffectiveStart(grp.games);
    if (statusById) out.sort((a, b) => BUCKET_ORDER.indexOf(a.key) - BUCKET_ORDER.indexOf(b.key));
    return out;
  }, [games, statusById]);

  if (games.length === 0) return null;

  return (
    <>
      {groups.map((grp) => {
        const collapsible = collapseEnded && grp.key === "ended";
        const expanded = !collapsible || endedExpanded;
        return (
        <section
          key={grp.key}
          className="mb-6 scroll-mt-[calc(var(--agenda-sticky-offset,54px)+8px)]"
          aria-label={grp.label}
          {...(grp.key === "now" || grp.key === "next"
            ? { "data-agora-target": grp.key }
            : {})}
        >
          {collapsible ? (
            <h2
              data-section-header
              className="sticky top-[var(--agenda-sticky-offset,54px)] z-30 mb-2.5 bg-background"
              style={{ fontFamily: "Bebas Neue, sans-serif" }}
            >
              <button
                type="button"
                aria-expanded={endedExpanded}
                aria-label={`${grp.label}, ${grp.games.length} ${grp.games.length === 1 ? "jogo" : "jogos"}`}
                onClick={() => setEndedExpanded((v) => !v)}
                className="flex w-full min-h-11 items-center gap-2 py-1.5 text-left text-[20px] uppercase tracking-wide focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70"
              >
                <span className="text-[22px] leading-none" aria-hidden>{grp.emoji}</span>
                <span className="text-white/70">{grp.label}</span>
                <span className="text-white/65 text-xs normal-case tracking-normal font-normal">
                  · {grp.games.length} {grp.games.length === 1 ? "jogo" : "jogos"}
                  {grp.hint ? ` · ${grp.hint}` : ""}
                </span>
                <ChevronDown
                  className={`ml-auto h-5 w-5 shrink-0 text-white/70 transition-transform motion-reduce:transition-none ${endedExpanded ? "rotate-180" : ""}`}
                  aria-hidden
                />
              </button>
            </h2>
          ) : (
            <SectionHeader
              emoji={grp.emoji}
              label={grp.label}
              count={grp.games.length}
              hint={grp.hint}
              labelClassName={
                grp.key === "now" ? "text-[#ff3b3b]" : grp.key === "ended" ? "text-white/70" : "text-white"
              }
            />
          )}
          {expanded && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {grp.games.map((g, i) => (
                <GamePremiumCard key={g.id} game={g} index={i} showSport showActions={showActions} />
              ))}
            </div>
          )}
        </section>
        );
      })}
    </>
  );
};
