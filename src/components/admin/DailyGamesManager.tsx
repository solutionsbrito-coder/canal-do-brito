import { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAllDailyGames, useUpdateDailyGame, useDeleteDailyGame, useInsertDailyGames, useDeleteDailyGamesByDate, normalizeChannelsList } from "@/hooks/useDailyGames";
import { formatCountdown } from "@/lib/dateUtils";
import { detectSportType, SPORT_EMOJI, SPORT_LABEL, getLocalDateString, isDawnGame, getEffectiveGameDate, isNonAdversarial, sortByEffectiveStart, type SportType } from "@/lib/gameUtils";
import { useChannelMappings, type ChannelMapping } from "@/hooks/useChannelMappings";
import { ChannelAutocompleteInput } from "@/components/admin/ChannelAutocompleteInput";
import {
  buildBulkActiveUpdates,
  buildBulkChannelUpdates,
  runBulkUpdates,
  type BulkChannelMode,
} from "@/components/admin/adminGamesBulk";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { gameKey } from "@/lib/dedup";
import { findGameWarnings, hasWarnings, type GameWarnings, type ExistingGameLike } from "@/lib/gameWarnings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AdminEmptyState } from "@/components/admin/AdminStates";
import { Trash2, Pencil, Check, X, Plus, Loader2, Calendar, Clock, Archive, RefreshCw, ShieldCheck, Wand2, AlertTriangle, MoreVertical, Search, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const SPORT_OPTIONS = Object.keys(SPORT_LABEL) as SportType[];

export interface ReclassifyGameLike {
  id: string;
  home_team: string;
  away_team?: string | null;
  competition?: string | null;
  sport_type?: string | null;
}

export interface ReclassifyChange {
  id: string;
  label: string;
  from: SportType;
  to: SportType;
}

export interface ReclassifyPreview {
  /** Quantos jogos foram analisados (todas as datas, não arquivados). */
  scanned: number;
  changes: ReclassifyChange[];
  /** Resumo "de → para" com contagem, do maior para o menor. */
  summary: { from: SportType; to: SportType; count: number }[];
}

/**
 * Prévia do "Re-classificar esportes": o que MUDARIA se aplicar a detecção
 * por nome/competição sobre a classificação atual — sem escrever nada.
 * A detecção não enxerga tag #esporte nem correção manual, então jogo
 * classificado por tag pode "rebaixar" para futebol aqui; é exatamente
 * isso que a confirmação mostra antes de aplicar.
 */
export function computeReclassifyPreview(games: ReclassifyGameLike[]): ReclassifyPreview {
  const changes: ReclassifyChange[] = [];
  for (const g of games) {
    const from = (g.sport_type || "football") as SportType;
    const to = detectSportType(g.competition || "", `${g.home_team} ${g.away_team ?? ""}`);
    if (to !== from) {
      changes.push({
        id: g.id,
        label: g.away_team?.trim() ? `${g.home_team} x ${g.away_team}` : g.home_team,
        from,
        to,
      });
    }
  }
  const byPair = new Map<string, { from: SportType; to: SportType; count: number }>();
  for (const c of changes) {
    const key = `${c.from}->${c.to}`;
    const cur = byPair.get(key);
    if (cur) cur.count++;
    else byPair.set(key, { from: c.from, to: c.to, count: 1 });
  }
  return {
    scanned: games.length,
    changes,
    summary: [...byPair.values()].sort((a, b) => b.count - a.count),
  };
}

export interface DailyGamesManagerProps {
  /** Programming date, controlled by AdminProgramacao so the paste flow and
   * this list share one date. Uncontrolled (own state) when omitted. */
  selectedDate?: string;
  onSelectedDateChange?: (date: string) => void;
  /** Busca de jogos, controlada pela URL (?q=) em AdminProgramacao. */
  search?: string;
  onSearchChange?: (search: string) => void;
}

export const DailyGamesManager = ({ selectedDate: controlledDate, onSelectedDateChange, search: controlledSearch, onSearchChange }: DailyGamesManagerProps = {}) => {
  const today = getLocalDateString();
  const [internalDate, setInternalDate] = useState(today);
  const selectedDate = controlledDate ?? internalDate;
  const setSelectedDate = onSelectedDateChange ?? setInternalDate;
  const queryClient = useQueryClient();
  const { data: games, isLoading } = useAllDailyGames(selectedDate);
  const updateGame = useUpdateDailyGame();
  const deleteGame = useDeleteDailyGame();
  const deleteByDate = useDeleteDailyGamesByDate();
  const insertGames = useInsertDailyGames();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [sportFilter, setSportFilter] = useState<string | null>(null);
  const [showSuspect, setShowSuspect] = useState(false);
  const [internalSearch, setInternalSearch] = useState("");
  const search = controlledSearch ?? internalSearch;
  const setSearch = onSearchChange ?? setInternalSearch;
  const { data: channelMappings } = useChannelMappings();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkSport, setBulkSport] = useState<SportType>("football");
  const [pendingConfirm, setPendingConfirm] = useState<{ kind: "archive-day" | "clear-day" | "delete-game" | "remove-duplicates"; payload: any } | null>(null);

  // Seleção NÃO vaza entre dias: trocar a data limpa selecionados (e a
  // edição aberta), senão ação em massa atingia jogo de outro dia.
  useEffect(() => {
    setSelectedIds(new Set());
    setEditingId(null);
  }, [selectedDate]);

  // Live countdown tick
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Sport counts
  const sportCounts = useMemo(() => {
    if (!games) return {};
    return games.reduce<Record<string, number>>((acc, g) => {
      const st = g.sport_type || "football";
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    }, {});
  }, [games]);

  // Pre-compute "suggested" sport for each game (for divergence highlight + suspect filter)
  const suggestionMap = useMemo(() => {
    const map = new Map<string, SportType>();
    if (!games) return map;
    for (const g of games) {
      map.set(g.id, detectSportType(g.competition || "", `${g.home_team} ${g.away_team}`));
    }
    return map;
  }, [games]);

  const suspectCount = useMemo(() => {
    if (!games) return 0;
    return games.filter((g) => suggestionMap.get(g.id) !== (g.sport_type || "football")).length;
  }, [games, suggestionMap]);

  const filteredGames = useMemo(() => {
    if (!games) return [];
    let list = games;
    if (sportFilter) list = list.filter((g) => (g.sport_type || "football") === sportFilter);
    if (showSuspect) list = list.filter((g) => suggestionMap.get(g.id) !== (g.sport_type || "football"));
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((g) =>
        [g.home_team, g.away_team, g.competition, g.competition_detail, ...(g.channels || [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q)
      );
    }
    // Ordem efetiva (dia esportivo), igual ao público: o jogo das 00:00
    // é o fim do dia e vai por último — a query ordena por game_time
    // puro, o que o punha primeiro.
    return sortByEffectiveStart(list);
  }, [games, sportFilter, showSuspect, suggestionMap, search]);

  const hasFilters = !!sportFilter || showSuspect || !!search.trim();
  const clearFilters = () => {
    setSportFilter(null);
    setShowSuspect(false);
    setSearch("");
  };


  const handleToggleActive = (id: string, current: boolean) => {
    updateGame.mutate(
      { id, active: !current },
      {
        onSuccess: () => {
          toast.success(current ? "Jogo desativado" : "Jogo ativado", {
            action: {
              label: "Desfazer",
              onClick: () => updateGame.mutate({ id, active: current }),
            },
          });
        },
        onError: (err: any) => toast.error(err?.message || "Erro ao atualizar o jogo"),
      }
    );
  };


  const handleQuickSportChange = (id: string, sport: SportType) => {
    updateGame.mutate({ id, sport_type: sport });
  };

  const handleAutoOne = (game: any) => {
    const correct = detectSportType(game.competition || "", `${game.home_team} ${game.away_team}`);
    if (correct === game.sport_type) {
      toast.info(`Já está como ${SPORT_LABEL[correct]}`);
      return;
    }
    updateGame.mutate({ id: game.id, sport_type: correct });
    toast.success(`${SPORT_EMOJI[correct]} ${SPORT_LABEL[correct]}`);
  };

  const handleDuplicateTomorrow = async (game: any) => {
    const d = new Date(`${game.date}T12:00:00`);
    d.setDate(d.getDate() + 1);
    const nextDate = d.toISOString().slice(0, 10);
    try {
      const result = await insertGames.mutateAsync([
        {
          date: nextDate,
          home_team: game.home_team,
          away_team: game.away_team,
          competition: game.competition || "",
          competition_detail: game.competition_detail || "",
          game_time: game.game_time,
          channels: game.channels || [],
          is_live: false,
          is_womens: !!game.is_womens,
          active: true,
          archived: false,
          sport_type: game.sport_type || "football",
          status_short: "NS",
          elapsed_minutes: null,
          publish_at: null,
        } as any,
      ]);
      if (result.skipped > 0) toast.warning(`Já existe em ${nextDate}`);
      else
        toast.success(`Duplicado para ${nextDate}`, {
          action: { label: "Ver dia", onClick: () => setSelectedDate(nextDate) },
        });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao duplicar");
    }
  };



  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const [bulkChannel, setBulkChannel] = useState("");
  const [bulkChannelMode, setBulkChannelMode] = useState<BulkChannelMode>("add");
  const [pendingBulk, setPendingBulk] = useState<
    | { kind: "channel"; ids: string[]; channels: string[]; mode: BulkChannelMode; changing: number }
    | { kind: "active"; ids: string[]; active: boolean; changing: number }
    | null
  >(null);
  const [applyingBulk, setApplyingBulk] = useState(false);

  const selectedGames = () => (games ?? []).filter((g) => selectedIds.has(g.id));

  /** Canal/ativar em massa: confirmação com contagem antes de escrever. */
  const requestBulkChannel = () => {
    const channels = normalizeChannelsList(bulkChannel);
    if (selectedIds.size === 0) return;
    if (channels.length === 0) {
      toast.error("Informe ao menos um canal para aplicar em massa");
      return;
    }
    const changing = buildBulkChannelUpdates(selectedGames(), channels, bulkChannelMode).length;
    setPendingBulk({ kind: "channel", ids: Array.from(selectedIds), channels, mode: bulkChannelMode, changing });
  };

  const requestBulkActive = (active: boolean) => {
    if (selectedIds.size === 0) return;
    const changing = buildBulkActiveUpdates(selectedGames(), active).length;
    setPendingBulk({ kind: "active", ids: Array.from(selectedIds), active, changing });
  };

  const confirmBulk = async () => {
    if (!pendingBulk) return;
    const byId = new Map((games ?? []).map((g) => [g.id, g]));
    const targets = pendingBulk.ids.map((id) => byId.get(id)).filter(Boolean) as NonNullable<
      ReturnType<typeof byId.get>
    >[];
    const updates =
      pendingBulk.kind === "channel"
        ? buildBulkChannelUpdates(targets, pendingBulk.channels, pendingBulk.mode)
        : buildBulkActiveUpdates(targets, pendingBulk.active);
    if (updates.length === 0) {
      toast.info("Nada a mudar: os selecionados já estão assim");
      setPendingBulk(null);
      return;
    }
    setApplyingBulk(true);
    try {
      // Mutação existente, jogo a jogo; falha parcial é reportada e os
      // que falharam CONTINUAM selecionados para tentar de novo.
      const { okIds, failed } = await runBulkUpdates(updates, (u) =>
        updateGame.mutateAsync({ id: u.id, ...u.updates } as any),
      );
      const label =
        pendingBulk.kind === "channel"
          ? pendingBulk.mode === "add"
            ? "canal adicionado"
            : "canais substituídos"
          : pendingBulk.active
            ? "ativado(s)"
            : "desativado(s)";
      if (failed.length === 0) {
        toast.success(`${okIds.length} jogo(s): ${label}`);
        clearSelection();
        setBulkChannel("");
      } else {
        toast.warning(
          `${okIds.length} ok, ${failed.length} com erro (${failed[0].message}). Os que falharam seguem selecionados.`,
        );
        setSelectedIds(new Set(failed.map((f) => f.id)));
      }
      setPendingBulk(null);
    } finally {
      setApplyingBulk(false);
    }
  };

  const [pendingBulkSport, setPendingBulkSport] = useState<{ ids: string[]; sport: SportType } | null>(null);
  const [applyingBulkSport, setApplyingBulkSport] = useState(false);

  /** Aplicar esporte em massa pede confirmação antes de escrever. */
  const handleBulkSport = () => {
    if (selectedIds.size === 0) return;
    setPendingBulkSport({ ids: Array.from(selectedIds), sport: bulkSport });
  };

  const confirmBulkSport = async () => {
    if (!pendingBulkSport) return;
    const { ids, sport } = pendingBulkSport;
    setApplyingBulkSport(true);
    try {
      const { error } = await supabase
        .from("daily_games")
        .update({ sport_type: sport })
        .in("id", ids);
      if (error) throw error;
      toast.success(`${ids.length} jogo(s) alterado(s) para ${SPORT_EMOJI[sport]} ${SPORT_LABEL[sport]}`);
      clearSelection();
      queryClient.invalidateQueries({ queryKey: ["daily_games"] });
      setPendingBulkSport(null);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setApplyingBulkSport(false);
    }
  };

  const handleArchiveDay = () => {
    const nonArchived = games?.filter((g) => !g.archived) || [];
    if (nonArchived.length === 0) {
      toast.info("Nenhum jogo para arquivar nesta data");
      return;
    }
    setPendingConfirm({ kind: "archive-day", payload: { count: nonArchived.length } });
  };

  const confirmRemoveDuplicates = async () => {
    if (!pendingConfirm || pendingConfirm.kind !== "remove-duplicates") return;
    const { ids, count } = pendingConfirm.payload;
    setPendingConfirm(null);
    try {
      const { error } = await supabase
        .from("daily_games")
        .delete()
        .in("id", ids);
      if (error) throw error;
      toast.success(`${count} duplicata(s) removida(s)!`);
      queryClient.invalidateQueries({ queryKey: ["daily_games"] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const confirmArchiveDay = async () => {
    if (!pendingConfirm || pendingConfirm.kind !== "archive-day") return;
    setPendingConfirm(null);
    try {
      const { error } = await supabase
        .from("daily_games")
        .update({ archived: true, active: false } as any)
        .eq("date", selectedDate)
        .eq("archived", false);
      if (error) throw error;
      toast.success(`${pendingConfirm.payload.count} jogos arquivados!`);
      queryClient.invalidateQueries({ queryKey: ["daily_games"] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const [reclassifying, setReclassifying] = useState(false);
  const [pendingReclassify, setPendingReclassify] = useState<ReclassifyPreview | null>(null);
  const [applyingReclassify, setApplyingReclassify] = useState(false);

  /**
   * "Re-classificar esportes" NÃO escreve direto: primeiro lê todos os
   * jogos (todas as datas, não arquivados), calcula o que mudaria e abre
   * a confirmação com a contagem e o resumo de→para. Cancelar = nada muda.
   */
  const handleReclassifySports = async () => {
    setReclassifying(true);
    try {
      const { data: allGames, error } = await supabase
        .from("daily_games")
        .select("id, home_team, away_team, competition, sport_type")
        .eq("archived", false);

      if (error) throw error;
      if (!allGames || allGames.length === 0) {
        toast.info("Nenhum jogo encontrado para re-classificar");
        return;
      }

      const preview = computeReclassifyPreview(allGames as ReclassifyGameLike[]);
      if (preview.changes.length === 0) {
        toast.success("Todos os jogos já estão classificados como a detecção por nome sugere — nada a mudar.");
        return;
      }
      setPendingReclassify(preview);
    } catch (err: any) {
      toast.error(err.message || "Erro ao analisar os jogos para re-classificar");
    } finally {
      setReclassifying(false);
    }
  };

  const confirmReclassifySports = async () => {
    if (!pendingReclassify) return;
    const { changes } = pendingReclassify;
    setApplyingReclassify(true);
    let updated = 0;
    let failed = 0;
    try {
      for (const change of changes) {
        const { error: upErr } = await supabase
          .from("daily_games")
          .update({ sport_type: change.to })
          .eq("id", change.id);
        if (upErr) failed++;
        else updated++;
      }
      if (updated > 0) {
        toast.success(`${updated} jogo(s) re-classificado(s)!`);
        queryClient.invalidateQueries({ queryKey: ["daily_games"] });
      }
      if (failed > 0) {
        toast.error(`${failed} jogo(s) não puderam ser re-classificados.`);
      }
      setPendingReclassify(null);
    } finally {
      setApplyingReclassify(false);
    }
  };

  const [checkingDupes, setCheckingDupes] = useState(false);
  const handleCheckDuplicates = async () => {
    setCheckingDupes(true);
    try {
      const { data, error } = await supabase
        .from("daily_games")
        .select("id, date, home_team, away_team, game_time, sport_type, created_at")
        .eq("archived", false)
        .order("created_at", { ascending: true });
      if (error) throw error;

      const seen = new Map<string, string>();
      const dupeIds: string[] = [];
      for (const g of data || []) {
        const key = gameKey(g as any) + "|" + g.date;
        if (seen.has(key)) {
          dupeIds.push(g.id);
        } else {
          seen.set(key, g.id);
        }
      }

      if (dupeIds.length === 0) {
        toast.success("Nenhuma duplicata encontrada — banco limpo!");
        return;
      }

      setPendingConfirm({ kind: "remove-duplicates", payload: { ids: dupeIds, count: dupeIds.length } });
    } catch (err: any) {
      toast.error(err.message || "Erro ao verificar duplicatas");
    } finally {
      setCheckingDupes(false);
    }
  };

  const handleClearDay = () => {
    setPendingConfirm({ kind: "clear-day", payload: {} });
  };

  const confirmClearDay = async () => {
    if (!pendingConfirm || pendingConfirm.kind !== "clear-day") return;
    setPendingConfirm(null);
    try {
      await deleteByDate.mutateAsync(selectedDate);
      toast.success("Jogos do dia removidos!");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const activeCount = games?.filter((g) => g.active).length || 0;
  const scheduledCount = games?.filter((g) => g.publish_at && !g.active && new Date(g.publish_at) > new Date()).length || 0;

  const [publishingNow, setPublishingNow] = useState(false);

  const handlePublishScheduledNow = async () => {
    const ids = (games || [])
      .filter((g) => g.publish_at && !g.active && !g.archived)
      .map((g) => g.id);
    if (ids.length === 0) return;
    setPublishingNow(true);
    try {
      const { error } = await supabase
        .from("daily_games")
        .update({ active: true, publish_at: null } as any)
        .in("id", ids);
      if (error) throw error;
      toast.success(`${ids.length} jogo(s) publicado(s) agora`);
      queryClient.invalidateQueries({ queryKey: ["daily_games"] });
    } catch (err: any) {
      toast.error(err?.message || "Erro ao publicar");
    } finally {
      setPublishingNow(false);
    }
  };

  const confirmTitle = pendingConfirm
    ? pendingConfirm.kind === "archive-day"
      ? `Arquivar ${pendingConfirm.payload.count} jogos?`
      : pendingConfirm.kind === "clear-day"
        ? `Remover todos os jogos de ${selectedDate}?`
        : pendingConfirm.kind === "delete-game"
          ? `Remover "${pendingConfirm.payload.label || "jogo"}"?`
          : `Remover ${pendingConfirm.payload.count} duplicata(s)?`
    : "";

  const confirmDescription = pendingConfirm
    ? pendingConfirm.kind === "archive-day"
      ? "Os jogos serão arquivados e deixarão de aparecer na programação ativa."
      : pendingConfirm.kind === "clear-day"
        ? "Todos os jogos desta data serão excluídos permanentemente."
        : pendingConfirm.kind === "delete-game"
          ? "Este jogo será removido permanentemente."
          : "Será mantido o registro mais antigo e removidos os demais."
    : "";

  const handleConfirmAction = () => {
    if (!pendingConfirm) return;
    switch (pendingConfirm.kind) {
      case "archive-day": confirmArchiveDay(); break;
      case "clear-day": confirmClearDay(); break;
      case "delete-game": {
        const id = pendingConfirm.payload.id;
        setPendingConfirm(null);
        deleteGame.mutate(id, { onSuccess: () => toast.success("Jogo excluído!") });
        break;
      }
      case "remove-duplicates": confirmRemoveDuplicates(); break;
    }
  };

  return (
        <><div className="glass-panel rounded-2xl overflow-hidden">
      <div className="border-b border-white/[0.06] p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 font-display text-lg font-bold text-foreground">
              <Calendar className="h-4 w-4 shrink-0 text-emerald-400" />
              Jogos Publicados
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
              <span className="font-semibold text-emerald-400">{activeCount} ativos</span>
              {scheduledCount > 0 && (
                <span className="font-semibold text-amber-400">{scheduledCount} agendados</span>
              )}
              <span className="text-muted-foreground/60">{games?.length || 0} total</span>
            </div>
          </div>

          {/* Ações do dia — data + adicionar sempre visíveis; resto no menu */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex flex-col gap-0.5" title="A mesma data vale para a colagem de programação acima e para esta lista — mudar aqui muda lá também.">
              <span className="text-[9px] font-semibold text-muted-foreground">Data da programação</span>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Data da programação"
                className="glass-panel h-11 w-auto min-w-0 flex-1 border-white/[0.1] text-xs sm:flex-none"
              />
            </label>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowAddForm(!showAddForm)}
              className="min-h-11 shrink-0 text-xs"
            >
              <Plus className="mr-1 h-4 w-4" /> Adicionar
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Ações do dia"
                  className="min-h-11 shrink-0 gap-1 text-xs"
                >
                  <Settings2 className="h-4 w-4" /> Ações
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[100] w-56 bg-popover">
                <DropdownMenuItem onClick={handleReclassifySports} disabled={reclassifying} className="min-h-11 gap-2 text-xs">
                  {reclassifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 text-blue-400" />}
                  Re-classificar esportes
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleCheckDuplicates} disabled={checkingDupes} className="min-h-11 gap-2 text-xs">
                  {checkingDupes ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4 text-emerald-400" />}
                  Verificar duplicatas
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleArchiveDay} className="min-h-11 gap-2 text-xs text-amber-400 focus:text-amber-300">
                  <Archive className="h-4 w-4" /> Arquivar o dia
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleClearDay} className="min-h-11 gap-2 text-xs text-destructive focus:text-destructive">
                  <Trash2 className="h-4 w-4" /> Limpar o dia
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Busca + filtros por esporte */}
        <div className="mt-3 space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar time, competição ou canal…"
              aria-label="Buscar jogos"
              className="glass-panel h-11 border-white/[0.1] pl-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {Object.entries(sportCounts).map(([sport, count]) => (
              <button
                key={sport}
                onClick={() => setSportFilter(sportFilter === sport ? null : sport)}
                aria-pressed={sportFilter === sport}
                className={`min-h-8 rounded-full px-2.5 text-[11px] transition-colors ${
                  sportFilter === sport
                    ? "bg-primary/20 font-bold text-primary"
                    : "bg-white/[0.06] text-muted-foreground hover:bg-white/[0.1]"
                }`}
              >
                {SPORT_EMOJI[sport as SportType] || "⚽"} {SPORT_LABEL[sport as SportType] || sport} {count}
              </button>
            ))}
            {suspectCount > 0 && (
              <button
                onClick={() => setShowSuspect((s) => !s)}
                aria-pressed={showSuspect}
                className={`flex min-h-8 items-center gap-1 rounded-full px-2.5 text-[11px] transition-colors ${
                  showSuspect
                    ? "bg-amber-500/20 font-bold text-amber-300"
                    : "bg-amber-500/10 text-amber-400 hover:bg-amber-500/20"
                }`}
              >
                <AlertTriangle className="h-3 w-3" /> Suspeitos {suspectCount}
              </button>
            )}
            {hasFilters && (
              <button
                onClick={clearFilters}
                className="min-h-8 rounded-full px-2.5 text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="sticky top-0 z-20 space-y-2 border-b border-primary/20 bg-primary/10 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-primary">{selectedIds.size} selecionado(s)</span>
            <Select value={bulkSport} onValueChange={(v) => setBulkSport(v as SportType)}>
              <SelectTrigger aria-label="Esporte para aplicar em massa" className="h-11 min-w-0 flex-1 text-xs sm:w-44 sm:flex-none">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="z-[100] bg-popover">
                {SPORT_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s} className="text-xs">
                    {SPORT_EMOJI[s]} {SPORT_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={handleBulkSport} className="min-h-11 bg-primary text-xs text-primary-foreground">
              Aplicar esporte
            </Button>
            <Button size="sm" variant="ghost" onClick={() => requestBulkActive(true)} className="min-h-11 text-xs text-emerald-400 hover:bg-emerald-500/10">
              Ativar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => requestBulkActive(false)} className="min-h-11 text-xs text-amber-400 hover:bg-amber-500/10">
              Desativar
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection} className="min-h-11 text-xs">
              Limpar seleção
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <ChannelAutocompleteInput
                value={bulkChannel}
                onChange={setBulkChannel}
                mappings={channelMappings}
                placeholder="Canal(is) p/ os selecionados — ex.: SporTV"
                ariaLabel="Canal para aplicar em massa"
                maxLength={300}
              />
            </div>
            <div className="inline-flex overflow-hidden rounded-lg border border-white/[0.12]" role="group" aria-label="Modo do canal em massa">
              {([
                { key: "add" as const, label: "Adicionar" },
                { key: "replace" as const, label: "Substituir" },
              ]).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={bulkChannelMode === opt.key}
                  onClick={() => setBulkChannelMode(opt.key)}
                  className={`min-h-11 px-3 text-[11px] font-semibold ${
                    bulkChannelMode === opt.key ? "bg-primary/25 text-primary" : "text-muted-foreground hover:bg-white/[0.04]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <Button size="sm" onClick={requestBulkChannel} className="min-h-11 bg-primary text-xs text-primary-foreground">
              Aplicar canal
            </Button>
          </div>
        </div>
      )}


      {/* Scheduled games alert — they exist but are invisible to the public until publish_at */}
      {scheduledCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-5 sm:px-6 py-3 bg-amber-500/[0.08] border-b border-amber-500/20">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              {scheduledCount} jogo(s) agendado(s) — ainda invisíveis no site
            </p>
            <p className="text-[11px] text-muted-foreground">
              Eles não foram apagados: só aparecem para o público no horário agendado.
            </p>
          </div>
          <Button
            size="sm"
            onClick={handlePublishScheduledNow}
            disabled={publishingNow}
            className="min-h-11 sm:min-h-9 text-xs bg-amber-500 text-black hover:bg-amber-400 font-bold"
          >
            {publishingNow ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
            Publicar agora
          </Button>
        </div>
      )}



      <div className="space-y-3 p-4 sm:p-6">
        {showAddForm && (
          <AddGameForm
            date={selectedDate}
            channelMappings={channelMappings}
            onClose={() => setShowAddForm(false)}
            insertGames={insertGames}
            existingGames={games ?? []}
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : !games || games.length === 0 ? (
          <AdminEmptyState
            icon={Calendar}
            title={`Nenhum jogo para ${selectedDate}`}
            description="Adicione jogos manualmente ou processe um texto de programação."
          />
        ) : filteredGames.length === 0 ? (
          <AdminEmptyState
            icon={Search}
            title="Nenhum jogo com esses filtros"
            description="Ajuste a busca ou remova os filtros de esporte."
            action={
              <Button size="sm" variant="outline" onClick={clearFilters} className="min-h-11 text-xs">
                Limpar filtros
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {hasFilters && (
              <p className="px-1 text-[11px] text-muted-foreground" aria-live="polite">
                Mostrando {filteredGames.length} de {games.length} jogos
              </p>
            )}

            {filteredGames.map((game) => {
              const isScheduled = game.publish_at && !game.active && new Date(game.publish_at) > new Date();
              const isArchived = game.archived;
              const currentSport = (game.sport_type || "football") as SportType;
              const suggested = suggestionMap.get(game.id) || currentSport;
              const isDivergent = suggested !== currentSport;
              const isSelected = selectedIds.has(game.id);
              const isEditing = editingId === game.id;
              const gameLabel = game.away_team?.trim() ? `${game.home_team} x ${game.away_team}` : game.home_team;
              return (
                <div
                  key={game.id}
                  className={`rounded-xl glass-panel p-3 transition-all ${
                    isEditing ? "flex items-start gap-3" : "flex flex-col"
                  } ${
                    isArchived ? "opacity-30 border border-dashed border-muted-foreground/20" : !game.active && !isScheduled ? "opacity-40" : ""
                  } ${isDivergent && !isArchived ? "border border-amber-500/30" : ""} ${isSelected ? "ring-2 ring-primary/50" : ""}`}
                >
                  {isEditing ? (
                    <InlineEditForm
                      game={game}
                      channelMappings={channelMappings}
                      suggestedSport={suggested}
                      existingGames={games ?? []}
                      onSave={(updates) => {
                        if (Object.keys(updates).length === 0) {
                          setEditingId(null);
                          return;
                        }
                        updateGame.mutate(
                          { id: game.id, ...updates },
                          {
                            onSuccess: () => toast.success("Jogo atualizado"),
                            onError: (err: any) => toast.error(err?.message || "Erro ao salvar o jogo"),
                          }
                        );
                        setEditingId(null);
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  ) : (
                    <>
                      {/* ---- Linha 1: identificação ---- */}
                      <div className="flex items-start gap-3">
                        {!isArchived && (
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleSelected(game.id)}
                            aria-label={`Selecionar ${gameLabel}`}
                            className="mt-1 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-bold leading-snug text-foreground">
                            {gameLabel}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge className="bg-white/[0.06] text-muted-foreground border-white/[0.08] text-[11px] px-1.5 py-0 shrink-0 font-normal">
                              {SPORT_EMOJI[currentSport]} {SPORT_LABEL[currentSport]}
                            </Badge>
                            {isArchived && (
                              <Badge className="bg-muted/50 text-muted-foreground border-muted text-[11px] px-1.5 py-0 shrink-0 font-normal">
                                Arquivado
                              </Badge>
                            )}
                            {isScheduled && (
                              <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20 text-[11px] px-1.5 py-0 shrink-0 font-normal">
                                <Clock className="h-2.5 w-2.5 mr-0.5" />
                                {formatCountdown(game.publish_at!)}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-1 break-words text-[11px] text-muted-foreground">
                            {game.competition}
                            {game.competition_detail ? ` · ${game.competition_detail}` : ""}
                          </p>
                          <p className="break-words text-[11px] text-muted-foreground/60">
                            📺 {game.channels?.join(", ") || "—"}
                          </p>
                          {isDivergent && !isArchived && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-amber-400">
                              <span className="flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                Sugestão: {SPORT_EMOJI[suggested]} {SPORT_LABEL[suggested]}
                              </span>
                              <button
                                onClick={() => handleQuickSportChange(game.id, suggested)}
                                className="min-h-8 rounded bg-amber-500/20 px-2 font-semibold text-amber-300 hover:bg-amber-500/30"
                              >
                                Aceitar
                              </button>
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 text-right font-display text-base leading-none tabular-nums text-foreground/80">
                          {game.game_time?.slice(0, 5)}
                          {isDawnGame(game.game_time) && (
                            <span className="mt-1 block font-sans text-[10px] font-semibold text-amber-300">
                              🌙 fim do dia
                            </span>
                          )}
                        </span>
                      </div>

                      {/* ---- Linha 2: ações ---- */}
                      <div className="mt-2.5 flex items-center gap-1.5 border-t border-white/[0.06] pt-2">
                        {isArchived ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateGame.mutate({ id: game.id, archived: false, active: true })}
                            className="min-h-11 text-xs text-primary"
                          >
                            Desarquivar
                          </Button>
                        ) : (
                          <>
                            <Select value={currentSport} onValueChange={(v) => handleQuickSportChange(game.id, v as SportType)}>
                              <SelectTrigger
                                aria-label="Esporte do jogo"
                                className="h-11 min-w-0 flex-1 text-xs sm:max-w-[180px]"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="z-[100] bg-popover">
                                {SPORT_OPTIONS.map((s) => (
                                  <SelectItem key={s} value={s} className="text-xs">
                                    {SPORT_EMOJI[s]} {SPORT_LABEL[s]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            <div className="flex h-11 shrink-0 items-center px-1">
                              <Switch
                                checked={game.active}
                                onCheckedChange={() => handleToggleActive(game.id, game.active)}
                                aria-label={game.active ? "Desativar jogo" : "Ativar jogo"}
                              />
                            </div>

                            <button
                              onClick={() => setEditingId(game.id)}
                              aria-label="Editar jogo"
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/[0.06] hover:text-foreground"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>

                            {/* Ações secundárias diretas no desktop */}
                            <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                              <button
                                onClick={() => handleAutoOne(game)}
                                aria-label="Re-classificar este jogo"
                                title="Re-classificar este jogo"
                                className="flex h-11 w-11 items-center justify-center rounded-lg text-blue-400 hover:bg-blue-500/10"
                              >
                                <Wand2 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDuplicateTomorrow(game)}
                                aria-label="Duplicar para amanhã"
                                title="Duplicar para amanhã"
                                className="flex h-11 w-11 items-center justify-center rounded-lg text-emerald-400 hover:bg-emerald-500/10"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => setPendingConfirm({ kind: "delete-game", payload: { id: game.id, label: gameLabel } })}
                                aria-label="Remover jogo"
                                className="flex h-11 w-11 items-center justify-center rounded-lg text-destructive hover:bg-destructive/10"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>

                            {/* Menu compacto no mobile */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  aria-label="Mais ações"
                                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/[0.06] hover:text-foreground sm:hidden"
                                >
                                  <MoreVertical className="h-4 w-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="z-[100] w-52 bg-popover">
                                <DropdownMenuItem onClick={() => handleAutoOne(game)} className="min-h-11 gap-2 text-xs">
                                  <Wand2 className="h-4 w-4 text-blue-400" /> Re-classificar
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleDuplicateTomorrow(game)} className="min-h-11 gap-2 text-xs">
                                  <Plus className="h-4 w-4 text-emerald-400" /> Duplicar para amanhã
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => setPendingConfirm({ kind: "delete-game", payload: { id: game.id, label: gameLabel } })}
                                  className="min-h-11 gap-2 text-xs text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4" /> Remover jogo
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}

          </div>
        )}
      </div>
    </div>

      <AlertDialog open={!!pendingConfirm} onOpenChange={(o) => !o && setPendingConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAction}
              className={pendingConfirm?.kind === "delete-game" || pendingConfirm?.kind === "clear-day" || pendingConfirm?.kind === "remove-duplicates" ? "bg-destructive hover:bg-destructive/90" : ""}>
              {pendingConfirm?.kind === "archive-day" ? "Arquivar" : pendingConfirm?.kind === "clear-day" ? "Remover tudo" : "Confirmar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Canal/ativar em massa: confirmação com contagem — cancelar não muda nada */}
      <AlertDialog open={!!pendingBulk} onOpenChange={(o) => { if (!o && !applyingBulk) setPendingBulk(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingBulk?.kind === "channel"
                ? pendingBulk.mode === "add"
                  ? "Adicionar canal em massa?"
                  : "Substituir canais em massa?"
                : pendingBulk?.active
                  ? "Ativar jogos em massa?"
                  : "Desativar jogos em massa?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingBulk?.kind === "channel" ? (
                <>
                  Isso {pendingBulk.mode === "add" ? "adiciona" : "substitui os canais por"}{" "}
                  <strong>{pendingBulk.channels.join(", ")}</strong> em{" "}
                  <strong>{pendingBulk.changing} de {pendingBulk.ids.length} jogo(s) selecionado(s)</strong>
                  {pendingBulk.mode === "replace" ? " — os canais atuais deles são apagados" : " (sem duplicar quem já tem)"}.
                  Cancelar não muda nada.
                </>
              ) : (
                <>
                  Isso {pendingBulk?.active ? "ativa" : "desativa"}{" "}
                  <strong>{pendingBulk?.changing ?? 0} de {pendingBulk?.ids.length ?? 0} jogo(s) selecionado(s)</strong>.
                  Cancelar não muda nada.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={applyingBulk} className="min-h-11">Cancelar — não mudar nada</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmBulk(); }}
              disabled={applyingBulk}
              className="min-h-11 bg-amber-600 hover:bg-amber-700"
            >
              {applyingBulk ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Aplicar em {pendingBulk?.changing ?? 0} jogo(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Re-classificar: confirmação com prévia — cancelar não muda nada */}
      <AlertDialog open={!!pendingReclassify} onOpenChange={(o) => { if (!o && !applyingReclassify) setPendingReclassify(null); }}>
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Re-classificar esportes?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-left">
                <p>
                  Isso <strong>sobrescreve a classificação atual</strong> de{" "}
                  <strong>{pendingReclassify?.changes.length ?? 0} jogo(s)</strong> (de {pendingReclassify?.scanned ?? 0} analisados
                  em <strong>todas as datas</strong>, não arquivados) pela detecção automática por nome/competição.
                </p>
                <p>
                  A detecção <strong>não enxerga a tag #esporte</strong> nem correções manuais: jogo classificado por tag
                  pode voltar para futebol se o nome não revelar o esporte. Confira o resumo antes de aplicar:
                </p>
                <ul className="space-y-1">
                  {(pendingReclassify?.summary ?? []).map((row) => (
                    <li key={`${row.from}-${row.to}`} className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-1.5 text-[12px] text-foreground">
                      <span>
                        {SPORT_EMOJI[row.from] ?? ""} {SPORT_LABEL[row.from] ?? row.from} → {SPORT_EMOJI[row.to]} {SPORT_LABEL[row.to]}
                      </span>
                      <strong className="tabular-nums">×{row.count}</strong>
                    </li>
                  ))}
                </ul>
                {(pendingReclassify?.changes.length ?? 0) > 0 && (
                  <details>
                    <summary className="cursor-pointer text-[12px] font-semibold text-foreground">
                      Ver os jogos que mudariam ({pendingReclassify?.changes.length})
                    </summary>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                      {(pendingReclassify?.changes ?? []).map((c) => (
                        <li key={c.id} className="text-[12px] text-muted-foreground">
                          {c.label} — {SPORT_LABEL[c.from] ?? c.from} → {SPORT_LABEL[c.to]}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <p>Cancelar não muda nada.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={applyingReclassify} className="min-h-11">Cancelar — não mudar nada</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmReclassifySports(); }}
              disabled={applyingReclassify}
              className="min-h-11 bg-amber-600 hover:bg-amber-700"
            >
              {applyingReclassify ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Aplicar em {pendingReclassify?.changes.length ?? 0} jogo(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Esporte em massa (selecionados/suspeitos): confirmação antes de escrever */}
      <AlertDialog open={!!pendingBulkSport} onOpenChange={(o) => { if (!o && !applyingBulkSport) setPendingBulkSport(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aplicar esporte em massa?</AlertDialogTitle>
            <AlertDialogDescription>
              Isso muda o esporte de <strong>{pendingBulkSport?.ids.length ?? 0} jogo(s) selecionado(s)</strong> para{" "}
              <strong>
                {pendingBulkSport ? `${SPORT_EMOJI[pendingBulkSport.sport]} ${SPORT_LABEL[pendingBulkSport.sport]}` : ""}
              </strong>
              , sobrescrevendo a classificação atual deles. Cancelar não muda nada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={applyingBulkSport} className="min-h-11">Cancelar — não mudar nada</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmBulkSport(); }}
              disabled={applyingBulkSport}
              className="min-h-11 bg-amber-600 hover:bg-amber-700"
            >
              {applyingBulkSport ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Aplicar em {pendingBulkSport?.ids.length ?? 0} jogo(s)
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
        </>
  );
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1">
    <label className="block text-[11px] uppercase tracking-wider text-muted-foreground">{label}</label>
    {children}
  </div>
);

/** ISO -> value for <input type="datetime-local"> in local time */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "2026-11-07" -> "07/11" */
const formatDayMonth = (ds: string): string => {
  const [, m, d] = ds.split("-");
  return `${d}/${m}`;
};

export const InlineEditForm = ({
  game,
  suggestedSport,
  onSave,
  onCancel,
  existingGames,
  channelMappings,
}: {
  game: any;
  suggestedSport?: SportType;
  /** Canais cadastrados + aliases p/ autocomplete (texto livre continua). */
  channelMappings?: Map<string, ChannelMapping> | null;
  onSave: (u: any) => void;
  onCancel: () => void;
  /** Jogos do dia (o próprio é excluído pela checagem via excludeId). */
  existingGames: ExistingGameLike[];
}) => {
  const [home, setHome] = useState(game.home_team ?? "");
  const [away, setAway] = useState(game.away_team ?? "");
  const [comp, setComp] = useState(game.competition ?? "");
  const [detail, setDetail] = useState(game.competition_detail ?? "");
  const [date, setDate] = useState(game.date ?? "");
  const [time, setTime] = useState(game.game_time?.slice(0, 5) || "");
  const [channels, setChannels] = useState(game.channels?.join(", ") || "");
  const [sport, setSport] = useState<SportType>((game.sport_type || "football") as SportType);
  const [active, setActive] = useState(!!game.active);
  const [isLive, setIsLive] = useState(!!game.is_live);
  const [isWomens, setIsWomens] = useState(!!game.is_womens);
  const [publishAt, setPublishAt] = useState(toLocalInput(game.publish_at));

  const trimmedHome = home.trim();
  const trimmedAway = away.trim();
  const nonAdversarial = isNonAdversarial(sport);
  // Evento único: sem adversário. Ligado por padrão quando o jogo já não tem visitante.
  const [singleEvent, setSingleEvent] = useState(!((game.away_team ?? "").trim()));
  const validTime = /^\d{2}:\d{2}$/.test(time);
  const error = !trimmedHome
    ? (nonAdversarial || singleEvent ? "Informe o nome do evento." : "Informe o time da casa.")
    : !validTime
      ? "Informe um horário válido (HH:MM)."
      : null;


  const buildUpdates = () => {
    const next: Record<string, any> = {};
    const nextChannels = normalizeChannelsList(channels);
    const currentChannels: string[] = game.channels || [];
    const publishIso = publishAt ? new Date(publishAt).toISOString() : null;

    if (trimmedHome !== game.home_team) next.home_team = trimmedHome;
    const effectiveAway = singleEvent ? "" : trimmedAway;
    if (effectiveAway !== (game.away_team ?? "")) next.away_team = effectiveAway;
    if (comp.trim() !== (game.competition ?? "")) next.competition = comp.trim();
    if (detail.trim() !== (game.competition_detail ?? "")) next.competition_detail = detail.trim();
    if (date !== game.date) next.date = date;
    if (time !== game.game_time?.slice(0, 5)) next.game_time = time;
    if (nextChannels.join("|") !== currentChannels.join("|")) next.channels = nextChannels;
    if (sport !== (game.sport_type || "football")) next.sport_type = sport;
    if (active !== !!game.active) next.active = active;
    if (isLive !== !!game.is_live) {
      next.is_live = isLive;
      next.status_short = isLive ? "LIVE" : "NS";
      if (!isLive) next.elapsed_minutes = null;
    }
    if (isWomens !== !!game.is_womens) next.is_womens = isWomens;
    if (publishIso !== (game.publish_at ?? null)) next.publish_at = publishIso;
    return next;
  };

  const isDirty = Object.keys(buildUpdates()).length > 0;

  const [warnings, setWarnings] = useState<GameWarnings | null>(null);

  const handleSave = (force = false) => {
    if (error) return;
    const updates = buildUpdates();
    if (Object.keys(updates).length === 0) {
      onSave(updates);
      return;
    }
    // Mesmo aviso do cadastro avulso, aplicado à edição: duplicata
    // provável ou conflito de horário pedem confirmação, sem travar.
    // A checagem filtra pela data editada, então mudar o jogo de dia
    // não gera falso aviso contra o dia antigo (o dia novo não está
    // carregado aqui) — limitação documentada, não um falso positivo.
    if (!force) {
      const found = findGameWarnings(
        existingGames.filter((g: ExistingGameLike & { archived?: boolean }) => !g.archived),
        {
          date,
          home_team: trimmedHome,
          away_team: singleEvent ? "" : trimmedAway,
          game_time: time,
        },
        game.id,
      );
      if (hasWarnings(found)) {
        setWarnings(found);
        return;
      }
    }
    setWarnings(null);
    onSave(updates);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSave();
    }
  };

  return (
    <div className="flex-1 min-w-0 space-y-3" onKeyDown={handleKeyDown}>
      <label className="flex items-center justify-between gap-2 min-h-11 rounded-lg border border-white/[0.06] px-3">
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
          Evento único (sem confronto)
        </span>
        <Switch
          checked={singleEvent}
          onCheckedChange={(v) => {
            setSingleEvent(v);
            if (v) setAway("");
          }}
          aria-label="Evento único (sem confronto)"
        />
      </label>

      <div className={`grid grid-cols-1 gap-2 ${singleEvent ? "" : "sm:grid-cols-2"}`}>
        <Field label={singleEvent || nonAdversarial ? "Evento / prova" : "Time casa"}>
          <Input
            value={home}
            onChange={(e) => setHome(e.target.value)}
            maxLength={120}
            placeholder={singleEvent || nonAdversarial ? "Ex.: GP do Brasil · UFC 300 · Kings League" : "Ex.: Flamengo"}
            className="h-11 text-sm"
          />
        </Field>
        {!singleEvent && (
          <Field label="Time visitante (opcional)">
            <Input
              value={away}
              onChange={(e) => setAway(e.target.value)}
              maxLength={120}
              placeholder="Deixe vazio para evento único"
              className="h-11 text-sm"
            />
          </Field>
        )}
      </div>


      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Field label="Competição">
          <Input value={comp} onChange={(e) => setComp(e.target.value)} maxLength={120} className="h-11 text-sm" />
        </Field>
        <Field label="Detalhe / fase">
          <Input value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={120} placeholder="Ex.: 12ª rodada" className="h-11 text-sm" />
        </Field>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Field label="Data">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 text-sm" />
        </Field>
        <Field label="Horário">
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 text-sm" />
        </Field>
      </div>

      {validTime && isDawnGame(time) && date && (
        <p className="text-[11px] text-amber-400">
          🌙 Madrugada: acontece em {formatDayMonth(getEffectiveGameDate(date, time))} às {time} (Brasília), por último na lista do dia {formatDayMonth(date)}.
        </p>
      )}

      <Field label="Canais (separados por vírgula)">
        <ChannelAutocompleteInput
          value={channels}
          onChange={setChannels}
          mappings={channelMappings}
          maxLength={300}
          placeholder="Globo, SporTV"
          ariaLabel="Canais do jogo"
        />
      </Field>

      <Field label="Esporte">
        <Select value={sport} onValueChange={(v) => setSport(v as SportType)}>
          <SelectTrigger className="h-11 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-[100] bg-popover">
            {SPORT_OPTIONS.map((s) => (
              <SelectItem key={s} value={s} className="text-sm">
                {SPORT_EMOJI[s]} {SPORT_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      {suggestedSport && suggestedSport !== sport && (
        <button
          type="button"
          onClick={() => setSport(suggestedSport)}
          className="flex items-center gap-1.5 text-[11px] text-amber-400 hover:text-amber-300 min-h-11"
        >
          <Wand2 className="h-3 w-3" />
          Usar sugestão: {SPORT_EMOJI[suggestedSport]} {SPORT_LABEL[suggestedSport]}
        </button>
      )}

      <Field label="Agendar publicação (opcional)">
        <div className="flex items-center gap-2">
          <Input
            type="datetime-local"
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            className="h-11 text-sm"
          />
          {publishAt && (
            <Button size="sm" variant="ghost" onClick={() => setPublishAt("")} className="min-h-11 text-xs shrink-0">
              Limpar
            </Button>
          )}
        </div>
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          { label: "Ativo", value: active, set: setActive },
          { label: "Ao vivo", value: isLive, set: setIsLive },
          { label: "Feminino", value: isWomens, set: setIsWomens },
        ].map((s) => (
          <label key={s.label} className="flex items-center justify-between gap-2 min-h-11 rounded-lg border border-white/[0.06] px-3">
            <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{s.label}</span>
            <Switch checked={s.value} onCheckedChange={(v) => s.set(v)} aria-label={s.label} />
          </label>
        ))}
      </div>

      {error && (
        <p className="text-[11px] text-destructive" role="alert">
          {error}
        </p>
      )}

      {warnings && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2" role="alert">
          <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" /> Atenção — já existe algo parecido neste dia:
          </p>
          {warnings.duplicates.length > 0 && (
            <p className="text-xs text-white/85">
              <span className="font-bold">Duplicata provável:</span> {warnings.duplicates.join("; ")}
            </p>
          )}
          {warnings.timeConflicts.length > 0 && (
            <p className="text-xs text-white/85">
              <span className="font-bold">Mesmo horário:</span> {warnings.timeConflicts.join("; ")}
            </p>
          )}
          <p className="text-[11px] text-white/60">
            Isso é só um aviso — você pode salvar mesmo assim. Se preferir, clique em Revisar, ajuste os
            campos e clique em Salvar novamente para rechecar.
          </p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" onClick={() => handleSave(true)} className="h-8 text-xs bg-amber-600 hover:bg-amber-600/90">
              Salvar mesmo assim
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWarnings(null)} className="h-8 text-xs">
              Revisar
            </Button>
          </div>
        </div>
      )}

      <div className="flex gap-2 pt-1">
        <Button
          size="sm"
          onClick={() => handleSave(false)}
          disabled={!!error || !isDirty}
          className="min-h-11 text-xs bg-emerald-600 hover:bg-emerald-600/90"
        >
          <Check className="h-3 w-3 mr-1" /> Salvar
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} className="min-h-11 text-xs">
          <X className="h-3 w-3 mr-1" /> Cancelar
        </Button>
      </div>
    </div>
  );
};


const AddGameForm = ({
  date,
  onClose,
  insertGames,
  existingGames,
  channelMappings,
}: {
  date: string;
  onClose: () => void;
  insertGames: any;
  existingGames: any[];
  channelMappings?: Map<string, ChannelMapping> | null;
}) => {
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [comp, setComp] = useState("");
  const [time, setTime] = useState("");
  const [formDate, setFormDate] = useState(date);
  const [channels, setChannels] = useState("");
  const [sportMode, setSportMode] = useState<"auto" | SportType>("auto");
  const validAddTime = /^\d{2}:\d{2}$/.test(time);
  /** Avisos do Lote 1: exibidos antes de inserir; nunca bloqueiam sozinhos. */
  const [warnings, setWarnings] = useState<GameWarnings | null>(null);

  const handleAdd = async (force = false) => {
    const trimmedHome = home.trim();
    const trimmedAway = away.trim();
    if (!trimmedHome || !/^\d{2}:\d{2}$/.test(time)) {
      toast.error("Preencha o evento/time e o horário (HH:MM)");
      return;
    }

    // Lote 1: checa duplicata (mesma data + confronto) e conflito de
    // horário (mesma data + horário, outro confronto) nos jogos não
    // arquivados do dia. Com aviso, pede confirmação; sem aviso, insere.
    if (!force) {
      const found = findGameWarnings(
        (existingGames ?? []).filter((g: any) => !g.archived),
        { date: formDate, home_team: trimmedHome, away_team: trimmedAway, game_time: time },
      );
      if (hasWarnings(found)) {
        setWarnings(found);
        return;
      }
    }

    const resolvedSport: SportType =
      sportMode === "auto"
        ? detectSportType(comp, `${trimmedHome} ${trimmedAway}`.trim())
        : sportMode;

    try {
      const result = await insertGames.mutateAsync([
        {
          date: formDate,
          home_team: trimmedHome,
          away_team: trimmedAway,
          competition: comp,
          competition_detail: "",
          game_time: time,
          channels: channels.split(",").map((c) => c.trim()).filter(Boolean),
          is_live: false,
          is_womens: trimmedHome.includes("(F)") || trimmedAway.includes("(F)"),
          active: true,
          archived: false,
          sport_type: resolvedSport,
          status_short: "NS",
        },
      ]);
      if (result.skipped > 0) {
        toast.warning("Jogo já existe — não foi adicionado");
      } else {
        toast.success(trimmedAway ? "Jogo adicionado!" : "Evento adicionado!");
      }
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="rounded-xl glass-panel p-4 space-y-3 border border-emerald-500/20">
      <p className="text-xs font-bold text-foreground">Adicionar Jogo / Evento Avulso</p>
      <div className="grid grid-cols-2 gap-2">
        <Input value={home} onChange={(e) => setHome(e.target.value)} placeholder="Time casa / Evento" className="h-8 text-xs" />
        <Input value={away} onChange={(e) => setAway(e.target.value)} placeholder="Visitante (vazio = evento)" className="h-8 text-xs" />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} aria-label="Data do jogo" className="h-8 text-xs" />
        <p className="text-[11px] text-muted-foreground self-center">
          {validAddTime && formDate
            ? isDawnGame(time)
              ? `🌙 Vai para ${formatDayMonth(formDate)} às ${time} — fim do dia: acontece em ${formatDayMonth(getEffectiveGameDate(formDate, time))} às ${time} (Brasília).`
              : `Vai para ${formatDayMonth(formDate)} às ${time} (Brasília).`
            : "Escolha a data e o horário do jogo."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Input value={comp} onChange={(e) => setComp(e.target.value)} placeholder="Competição" className="h-8 text-xs" />
        <Input value={time} onChange={(e) => setTime(e.target.value)} placeholder="HH:MM" className="h-8 text-xs" />
      </div>
      <ChannelAutocompleteInput
        value={channels}
        onChange={setChannels}
        mappings={channelMappings}
        placeholder="Canais (vírgula)"
        ariaLabel="Canais do novo jogo"
        maxLength={300}
      />
      <Select value={sportMode} onValueChange={(v) => setSportMode(v as any)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="z-[100] bg-popover">
          <SelectItem value="auto" className="text-xs">🪄 Auto (detectar)</SelectItem>
          {SPORT_OPTIONS.map((s) => (
            <SelectItem key={s} value={s} className="text-xs">
              {SPORT_EMOJI[s]} {SPORT_LABEL[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {warnings && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2" role="alert">
          <p className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" /> Atenção — já existe algo parecido neste dia:
          </p>
          {warnings.duplicates.length > 0 && (
            <p className="text-xs text-white/85">
              <span className="font-bold">Duplicata provável:</span> {warnings.duplicates.join("; ")}
            </p>
          )}
          {warnings.timeConflicts.length > 0 && (
            <p className="text-xs text-white/85">
              <span className="font-bold">Mesmo horário:</span> {warnings.timeConflicts.join("; ")}
            </p>
          )}
          <p className="text-[11px] text-white/60">
            Isso é só um aviso — você pode inserir mesmo assim. Se preferir, clique em Revisar, ajuste os
            campos e clique em Adicionar novamente para rechecar.
          </p>
          <div className="flex gap-2 pt-1">
            <Button size="sm" onClick={() => handleAdd(true)} disabled={insertGames.isPending} className="h-8 text-xs bg-amber-600 hover:bg-amber-600/90">
              Inserir mesmo assim
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setWarnings(null)} className="h-8 text-xs">
              Revisar
            </Button>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => handleAdd(false)} disabled={insertGames.isPending} className="h-7 text-xs bg-emerald-600">
          <Plus className="h-3 w-3 mr-1" /> {insertGames.isPending ? "Adicionando..." : "Adicionar"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} className="h-7 text-xs">
          Cancelar
        </Button>
      </div>
    </div>
  );
};
