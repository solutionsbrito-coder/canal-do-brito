import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatCountdown } from "@/lib/dateUtils";
import {
  formatEffectiveGameDateTime,
  formatShortDateTime,
  isDawnGame,
} from "@/lib/gameUtils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, Image, Trophy, Loader2, AlertTriangle, Newspaper } from "lucide-react";
import { useState, useEffect, forwardRef } from "react";

export interface ScheduledItem {
  id: string;
  type: "banner" | "game" | "news";
  label: string;
  publish_at: string;
  category?: string;
  /** Games only: programming day + clock time, for the effective game instant. */
  gameDate?: string;
  gameTime?: string;
}

/** Ciclo do job activate-scheduled (pg_cron a cada 15 min). */
export const ACTIVATION_CYCLE_MIN = 15;
/**
 * Margem além do ciclo: publish_at vencido há mais que isso já deveria ter
 * sido ativado pelo job — sinal de que a ativação automática pode ter parado.
 * Vencido há menos continua visível como "aguardando ativação" (nada some),
 * só sem o alarme de falha.
 */
export const ACTIVATION_GRACE_MS = 20 * 60_000;

export interface OverdueScheduledItem<T> {
  item: T;
  overdueMs: number;
  beyondGrace: boolean;
}

/**
 * Separa agendados em próximos (publish_at no futuro) e vencidos
 * (publish_at já passou e o item continua inativo). Antes os vencidos eram
 * filtrados fora da lista e sumiam de todas as telas se o job parasse.
 */
export function classifyScheduled<T extends { publish_at: string }>(
  items: T[],
  now: number,
): { upcoming: T[]; overdue: OverdueScheduledItem<T>[] } {
  const upcoming: T[] = [];
  const overdue: OverdueScheduledItem<T>[] = [];
  for (const item of items) {
    const t = new Date(item.publish_at).getTime();
    if (Number.isNaN(t)) continue;
    if (t > now) upcoming.push(item);
    else overdue.push({ item, overdueMs: now - t, beyondGrace: now - t > ACTIVATION_GRACE_MS });
  }
  upcoming.sort((a, b) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime());
  // Mais vencido primeiro: é o que está esperando há mais tempo.
  overdue.sort((a, b) => b.overdueMs - a.overdueMs);
  return { upcoming, overdue };
}

/** "5 min", "2 h 10 min", "3 d 4 h" — há quanto tempo está vencido. */
export function formatOverdueDuration(overdueMs: number): string {
  const totalMin = Math.floor(overdueMs / 60_000);
  if (totalMin < 1) return "menos de 1 min";
  if (totalMin < 60) return `${totalMin} min`;
  const hours = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  if (hours < 24) return min > 0 ? `${hours} h ${min} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours > 0 ? `${days} d ${restHours} h` : `${days} d`;
}

/**
 * Lines shown for a scheduled game: the EFFECTIVE game instant (sports-day
 * rule — a 00:00 game on 07/11 happens 08/11 00:00) and, separately labeled,
 * the publish instant. The old UI showed only publish_at ("07/11, 00:00"),
 * which every game shares and which is not the game time.
 */
export function formatGameActivation(game: {
  date: string;
  game_time: string;
  publish_at: string;
}): { gameLine: string; publishLine: string; isDawn: boolean } {
  const dawn = isDawnGame(game.game_time);
  return {
    gameLine: `Jogo ${formatEffectiveGameDateTime(game.date, game.game_time)}${dawn ? " · fim do dia" : ""}`,
    publishLine: `Publica ${formatShortDateTime(new Date(game.publish_at))}`,
    isDawn: dawn,
  };
}

/** Compartilhado com a faixa de ativações da Programação (mesma query/cache). */
export const useScheduledItems = () =>
  useQuery({
    queryKey: ["scheduled_items"],
    queryFn: async () => {
      const items: ScheduledItem[] = [];

      // Sem filtro de futuro: itens vencidos e ainda inativos precisam
      // continuar visíveis (alerta), não sumir da tela.
      const [bannersRes, gamesRes, newsRes] = await Promise.all([
        supabase
          .from("banners")
          .select("id, category, title, publish_at")
          .eq("active", false)
          .not("publish_at", "is", null)
          .order("publish_at", { ascending: true }),
        supabase
          .from("daily_games")
          .select("id, home_team, away_team, date, game_time, publish_at")
          .eq("active", false)
          .not("publish_at", "is", null)
          .order("publish_at", { ascending: true }),
        supabase
          .from("news_releases")
          .select("id, title, publish_at")
          .eq("active", false)
          .not("publish_at", "is", null)
          .order("publish_at", { ascending: true }),
      ]);

      // Erro de leitura não pode virar "nenhum agendado" em silêncio.
      const firstError = bannersRes.error ?? gamesRes.error ?? newsRes.error;
      if (firstError) throw firstError;

      for (const b of bannersRes.data ?? []) {
        if (b.publish_at) {
          items.push({
            id: b.id,
            type: "banner",
            label: b.title || `Banner ${b.category}`,
            publish_at: b.publish_at,
            category: b.category,
          });
        }
      }

      for (const g of gamesRes.data ?? []) {
        if (g.publish_at) {
          items.push({
            id: g.id,
            type: "game",
            label: `${g.home_team} x ${g.away_team}`,
            publish_at: g.publish_at,
            gameDate: g.date,
            gameTime: g.game_time,
          });
        }
      }

      for (const n of newsRes.data ?? []) {
        if (n.publish_at) {
          items.push({
            id: n.id,
            type: "news",
            label: n.title || "Novidade sem título",
            publish_at: n.publish_at,
          });
        }
      }

      items.sort((a, b) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime());
      return items;
    },
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 60_000,
    // Painel admin de alerta: reverifica periodicamente para um item que
    // vence (ou é ativado pelo job) aparecer/sumir sem recarregar a página.
    refetchInterval: 5 * 60_000,
  });

const TYPE_ICON = { banner: Image, game: Trophy, news: Newspaper } as const;
const TYPE_LABEL = { banner: "Banner", game: "Jogo", news: "Novidade" } as const;

export const UpcomingActivations = forwardRef<HTMLDivElement>((_props, ref) => {
  const { data: items, isLoading, isError, refetch } = useScheduledItems();
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(timer);
  }, []);

  if (isLoading) {
    return (
      <div ref={ref} className="glass-panel rounded-xl p-4 border border-amber-500/[0.15]">
        <div className="flex items-center gap-2 mb-3">
          <Clock className="h-4 w-4 text-amber-400" />
          <h3 className="text-xs font-bold text-foreground">Próximas Ativações</h3>
        </div>
        <div className="flex justify-center py-4">
          <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div ref={ref} className="glass-panel rounded-xl p-4 border border-rose-500/25" role="alert">
        <div className="flex items-center gap-2 flex-wrap">
          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          <p className="text-xs font-bold text-foreground flex-1 min-w-0">
            Não foi possível verificar as ativações agendadas.
          </p>
          <Button size="sm" variant="outline" onClick={() => void refetch()} className="text-xs min-h-[44px]">
            Tentar de novo
          </Button>
        </div>
        <p className="text-[10px] text-muted-foreground mt-1">
          Sem esta leitura não dá para saber se há item vencido aguardando ativação.
        </p>
      </div>
    );
  }

  const { upcoming, overdue } = classifyScheduled(items ?? [], Date.now());
  if (upcoming.length === 0 && overdue.length === 0) return null;

  const anyBeyondGrace = overdue.some((o) => o.beyondGrace);

  return (
    <div ref={ref} className="space-y-4">
      {overdue.length > 0 && (
        <div
          className={`glass-panel rounded-xl overflow-hidden border ${
            anyBeyondGrace
              ? "border-rose-500/30 bg-gradient-to-br from-rose-500/[0.08] to-rose-500/[0.01]"
              : "border-amber-500/[0.25] bg-gradient-to-br from-amber-500/[0.06] to-amber-500/[0.01]"
          }`}
          role="alert"
        >
          <div className={`p-4 border-b ${anyBeyondGrace ? "border-rose-500/15" : "border-amber-500/10"}`}>
            <div className="flex items-center gap-2">
              <AlertTriangle className={`h-4 w-4 shrink-0 ${anyBeyondGrace ? "text-rose-400" : "text-amber-400"}`} />
              <h3 className="text-xs font-bold text-foreground">
                {anyBeyondGrace
                  ? "Agendado vencido — a ativação automática pode ter parado"
                  : "Agendado aguardando ativação"}
              </h3>
              <Badge
                className={`text-[9px] px-1.5 py-0 ml-auto shrink-0 ${
                  anyBeyondGrace
                    ? "bg-rose-500/15 text-rose-300 border-rose-500/25"
                    : "bg-amber-500/15 text-amber-400 border-amber-500/20"
                }`}
              >
                {overdue.length} vencido{overdue.length !== 1 ? "s" : ""}
              </Badge>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">
              {anyBeyondGrace
                ? `Estes itens já deveriam ter sido publicados pelo job de ativação (ciclo de ${ACTIVATION_CYCLE_MIN} min) e continuam inativos. Confira a Programação e o job activate-scheduled.`
                : `A hora de publicar já passou; o job de ativação roda a cada ${ACTIVATION_CYCLE_MIN} min e deve publicar no próximo ciclo.`}
            </p>
          </div>
          <div className="p-3 space-y-2 max-h-64 overflow-y-auto scrollbar-none">
            {overdue.map(({ item, overdueMs, beyondGrace }) => {
              const Icon = TYPE_ICON[item.type];
              const gameLines =
                item.type === "game" && item.gameDate && item.gameTime
                  ? formatGameActivation({
                      date: item.gameDate,
                      game_time: item.gameTime,
                      publish_at: item.publish_at,
                    })
                  : null;
              return (
                <div key={`${item.type}-${item.id}`} className="flex items-center gap-3 rounded-lg glass-panel p-2.5">
                  <div className={`p-1.5 rounded-lg shrink-0 ${beyondGrace ? "bg-rose-500/10" : "bg-amber-500/10"}`}>
                    <Icon className={`h-3.5 w-3.5 ${beyondGrace ? "text-rose-400" : "text-amber-400"}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-semibold text-foreground truncate">
                      <span className="text-muted-foreground font-normal">{TYPE_LABEL[item.type]} · </span>
                      {item.label}
                    </p>
                    {gameLines && (
                      <p className="text-[10px] font-semibold text-foreground">
                        {gameLines.isDawn ? "🌙 " : ""}
                        {gameLines.gameLine}
                      </p>
                    )}
                    <p className="text-[10px] text-muted-foreground">
                      Deveria ter publicado {formatShortDateTime(new Date(item.publish_at))} · há {formatOverdueDuration(overdueMs)}
                    </p>
                  </div>
                  <Badge
                    className={`text-[9px] px-1.5 py-0 shrink-0 ${
                      beyondGrace
                        ? "bg-rose-500/15 text-rose-300 border-rose-500/25"
                        : "bg-amber-500/15 text-amber-400 border-amber-500/20"
                    }`}
                  >
                    {beyondGrace ? "vencido" : "aguardando"} há {formatOverdueDuration(overdueMs)}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {upcoming.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden border border-amber-500/[0.15] bg-gradient-to-br from-amber-500/[0.06] to-amber-500/[0.01]">
          <div className="p-4 border-b border-amber-500/10">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-bold text-foreground">Próximas Ativações</h3>
              <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20 text-[9px] px-1.5 py-0 ml-auto">
                {upcoming.length} pendente{upcoming.length !== 1 ? "s" : ""}
              </Badge>
            </div>
          </div>
          <div className="p-3 space-y-2 max-h-64 overflow-y-auto scrollbar-none">
            {upcoming.map((item) => {
              // Games show the EFFECTIVE game instant first (sports-day rule) and
              // the publish instant labeled separately — publish_at alone ("07/11,
              // 00:00") is shared by every game and is not the game time.
              const gameLines =
                item.type === "game" && item.gameDate && item.gameTime
                  ? formatGameActivation({
                      date: item.gameDate,
                      game_time: item.gameTime,
                      publish_at: item.publish_at,
                    })
                  : null;
              const Icon = TYPE_ICON[item.type];
              return (
                <div
                  key={`${item.type}-${item.id}`}
                  className="flex items-center gap-3 rounded-lg glass-panel p-2.5"
                >
                  <div className="p-1.5 rounded-lg bg-amber-500/10 shrink-0">
                    <Icon className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-semibold text-foreground truncate">
                      {item.label}
                    </p>
                    {gameLines ? (
                      <>
                        <p className="text-[10px] font-semibold text-foreground">
                          {gameLines.isDawn ? "🌙 " : ""}
                          {gameLines.gameLine}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {gameLines.publishLine}
                        </p>
                      </>
                    ) : (
                      <p className="text-[10px] text-muted-foreground">
                        Publica {formatShortDateTime(new Date(item.publish_at))}
                      </p>
                    )}
                  </div>
                  <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20 text-[9px] px-1.5 py-0 shrink-0">
                    {formatCountdown(item.publish_at)}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});

UpcomingActivations.displayName = "UpcomingActivations";
