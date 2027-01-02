import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { DailyGame } from "@/hooks/useDailyGames";
import type { Json } from "@/integrations/supabase/types";

export type ScheduleVersionAction = "publish" | "republish" | "restore";

export interface SchedulePublicationVersion {
  id: string;
  action: ScheduleVersionAction;
  dates: string[];
  game_count: number;
  games: DailyGame[];
  created_by: string | null;
  created_at: string;
}

export const useScheduleVersions = () =>
  useQuery({
    queryKey: ["schedule_publication_versions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("schedule_publication_versions")
        .select("id,action,dates,game_count,games,created_by,created_at")
        .order("created_at", { ascending: false })
        .limit(12);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        ...row,
        action: row.action as ScheduleVersionAction,
        games: Array.isArray(row.games) ? (row.games as unknown as DailyGame[]) : [],
      })) as SchedulePublicationVersion[];
    },
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

export const useCreateScheduleVersion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, dates, userId }: { action: Exclude<ScheduleVersionAction, "restore">; dates: string[]; userId: string }) => {
      const uniqueDates = [...new Set(dates)].sort();
      const { data: games, error: gamesError } = await supabase
        .from("daily_games")
        .select("*")
        .in("date", uniqueDates)
        .eq("source", "manual")
        .order("date", { ascending: true })
        .order("game_time", { ascending: true });
      if (gamesError) throw gamesError;
      const { error } = await supabase.from("schedule_publication_versions").insert({
        action,
        dates: uniqueDates,
        game_count: games?.length ?? 0,
        games: (games ?? []) as Json,
        created_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["schedule_publication_versions"] }),
  });
};

/** Payload de um jogo para a RPC de republicação (campos que a função lê). */
export interface RepublishGamePayload {
  date: string;
  game_time: string;
  home_team: string;
  away_team: string;
  competition?: string;
  competition_detail?: string | null;
  channels?: string[];
  sport_type?: string;
  active?: boolean;
  is_womens?: boolean;
  publish_at?: string | null;
  [key: string]: unknown;
}

export interface RepublishDayResult {
  version_id: string;
  date: string;
  prior_count: number;
  inserted: number;
  skipped_duplicates: number;
}

export interface RepublishSummary {
  dates: string[];
  priorCount: number;
  inserted: number;
  skippedDuplicates: number;
  results: RepublishDayResult[];
}

/**
 * Falha de republicação. `completedDates` lista as datas que já
 * republicaram (cada uma atômica, com snapshot prévio) antes da falha;
 * a data que falhou ficou exatamente como estava — a transação da RPC
 * desfaz snapshot, delete e insert juntos. Sem fallback para o caminho
 * antigo delete+insert: ele reintroduziria o risco que o E3 remove.
 */
export class RepublishError extends Error {
  completedDates: string[];
  failedDate: string;
  code?: string;
  constructor(message: string, failedDate: string, completedDates: string[], code?: string) {
    super(message);
    this.name = "RepublishError";
    this.failedDate = failedDate;
    this.completedDates = completedDates;
    this.code = code;
  }
}

/**
 * Republica uma ou mais datas via RPC atômica `republish_schedule_day`
 * (E3): uma chamada por data, em sequência. Cada data é uma transação
 * no banco — snapshot do estado anterior, delete do dia e insert do
 * payload, tudo ou nada.
 */
export async function republishScheduleDays(games: RepublishGamePayload[]): Promise<RepublishSummary> {
  const byDate = new Map<string, RepublishGamePayload[]>();
  for (const game of games) {
    const list = byDate.get(game.date) ?? [];
    list.push(game);
    byDate.set(game.date, list);
  }

  const results: RepublishDayResult[] = [];
  for (const [date, payload] of byDate) {
    const { data, error } = await supabase.rpc("republish_schedule_day", {
      _date: date,
      _games: payload as unknown as Json,
    });
    if (error) {
      throw new RepublishError(
        error.message || "Erro ao republicar",
        date,
        results.map((r) => r.date),
        error.code,
      );
    }
    const result = (data ?? {}) as Partial<RepublishDayResult>;
    results.push({
      version_id: String(result.version_id ?? ""),
      date: String(result.date ?? date),
      prior_count: Number(result.prior_count ?? 0),
      inserted: Number(result.inserted ?? 0),
      skipped_duplicates: Number(result.skipped_duplicates ?? 0),
    });
  }

  return {
    dates: results.map((r) => r.date),
    priorCount: results.reduce((sum, r) => sum + r.prior_count, 0),
    inserted: results.reduce((sum, r) => sum + r.inserted, 0),
    skippedDuplicates: results.reduce((sum, r) => sum + r.skipped_duplicates, 0),
    results,
  };
}

export const useRepublishScheduleDay = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (games: RepublishGamePayload[]) => republishScheduleDays(games),
    // Sucesso ou falha parcial: o dia e o histórico podem ter mudado.
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["daily_games"] }),
        qc.invalidateQueries({ queryKey: ["schedule_publication_versions"] }),
      ]);
    },
  });
};

export const useRestoreScheduleVersion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (versionId: string) => {
      const { data, error } = await supabase.rpc("restore_schedule_publication_version", { _version_id: versionId });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["daily_games"] }),
        qc.invalidateQueries({ queryKey: ["schedule_publication_versions"] }),
      ]);
    },
  });
};
