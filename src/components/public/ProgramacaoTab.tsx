import { useMemo, useState, useEffect, useCallback, useRef, type CSSProperties } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Radio, Clock, SearchX, RefreshCw, AlertCircle, Share2, Star } from "lucide-react";
import { PremiumCTA } from "@/components/public/cinema/PremiumCTA";
import { HomeCampaignBanner } from "@/components/public/HomeCampaignBanner";
import { useBannersByCategory } from "@/hooks/useBanners";
import { selectHomeCampaignBanners } from "@/lib/bannerCampaign";
import { useAllDailyGamesRange, type DailyGame } from "@/hooks/useDailyGames";
import { useRealtimeDailyGames } from "@/hooks/useRealtimeDailyGames";
import {
  sportLabelFor,
  sortByEffectiveStart,
  getLocalDateString,
  getGameStatus,
  belongsToDayView,
  midnightInSaoPaulo,
} from "@/lib/gameUtils";
import { groupGamesBySport } from "@/lib/agendaGrouping";
import { findMatchesInOtherDays, gameMatchesSearch, normalizeSearchText } from "@/lib/agendaSearch";
import {
  agendaTitleFor,
  allowedScheduleDates,
  isAllowedScheduleDate,
  visibleDayNavItems,
} from "@/lib/dayNav";
import { useMeuCanal } from "@/hooks/useMeuCanal";
import { hasAnyFollow, matchesFollowed } from "@/lib/meuCanal";
import { buildDayText, safeCopy } from "@/lib/whatsappText";
import { gameKey } from "@/lib/dedup";
import { offsetDateStr } from "@/lib/whatsappText";
import { isValidDateParam } from "@/lib/agendaRedirect";
import { useChannelMappings } from "@/hooks/useChannelMappings";
import { resolveChannel, resolveChannels } from "@/lib/channelResolver";
import { sortChannelFilterOptions, type ChannelFilterOption } from "@/lib/channelFilterOptions";
import { track } from "@/lib/analytics";
import { toast } from "sonner";
import {
  buildFilteredAgendaUrl,
  parseAgendaUrlFilters,
  serializeAgendaUrlFilters,
} from "@/lib/urlFilters";

import { LiveHeroCard } from "@/components/agenda/public/LiveHeroCard";
import { SportFilterBar, type FilterValue } from "@/components/agenda/public/SportFilterBar";
import { ScheduleToolbar, type StatusFilter, type SortMode } from "@/components/agenda/public/ScheduleToolbar";
import { HighlightsCarousel } from "@/components/agenda/public/HighlightsCarousel";
import { SportSection } from "@/components/agenda/public/SportSection";
import { TimeSection } from "@/components/agenda/public/TimeSection";
import { AgoraButton } from "@/components/agenda/public/AgoraButton";
import { EmptyDayState } from "@/components/agenda/public/EmptyDayState";
import { AgendaSkeleton } from "@/components/agenda/public/AgendaSkeleton";
import { Button } from "@/components/ui/button";
import { curateHighlights, detectedSport } from "@/components/agenda/public/highlightsCuration";

const SPORT_ORDER: string[] = [
  "football", "futsal", "basketball", "volleyball",
  "beach_volleyball", "tennis", "table_tennis", "padel",
  "beach_tennis", "american_football",
  "mma", "boxing", "judo", "taekwondo",
  "karate", "wrestling", "f1", "motorcycle",
  "hockey", "baseball", "handball", "rugby",
  "surf", "cycling", "swimming", "golf",
  "athletics", "gymnastics", "esports", "skate",
  "triathlon", "climbing", "badminton", "equestrian",
  "rowing", "canoeing", "sailing", "fencing",
  "archery", "weightlifting", "alpine_skiing", "snowboard",
  "poker", "snooker", "darts", "chess",
];

/** Remove visual duplicates (same teams + time + sport). */
function dedupGames(games: DailyGame[]): DailyGame[] {
  const seen = new Set<string>();
  const out: DailyGame[] = [];
  for (const g of games) {
    const k = `${g.date}|${gameKey(g)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(g);
  }
  return out;
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const ProgramacaoTab = () => {
  useRealtimeDailyGames();
  // Campanha da home (banners "Capa"): sem banner ativo no período,
  // nada muda; com banner, ele substitui o PremiumCTA do rodapé para
  // não duplicar campanha na mesma tela.
  const { data: coverBanners } = useBannersByCategory("cover");
  const campaignBanners = useMemo(
    () => selectHomeCampaignBanners(coverBanners),
    [coverBanners],
  );
  const [params, setParams] = useSearchParams();
  const today = getLocalDateString();
  const tomorrow = offsetDateStr(today, 1);
  const rawDate = params.get("date");
  const dateIsAllowed = rawDate ? isAllowedScheduleDate(rawDate, today) : true;
  const date = rawDate && dateIsAllowed ? rawDate : today;
  const dayOffset = Math.round(
    (Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000,
  );

  // Filtros persistentes na URL (Lote 2): a URL manda; sem param na URL,
  // vale o que estava salvo na sessão. Ex.: ?esporte=basketball,
  // ?time=Palmeiras, ?competicao=Brasileirão.
  const urlFilters = parseAgendaUrlFilters(params);
  const [filter, setFilterState] = useState<FilterValue>(() => {
    if (params.has("esporte")) return urlFilters.esporte;
    try { return (sessionStorage.getItem("agenda:sport") as FilterValue) || "all"; } catch { return "all"; }
  });
  const [search, setSearch] = useState(() => urlFilters.q);
  const [status, setStatusState] = useState<StatusFilter>(() => {
    if (params.has("status")) return urlFilters.status;
    try { return (sessionStorage.getItem("agenda:status") as StatusFilter) || "all"; } catch { return "all"; }
  });
  const [sort, setSortState] = useState<SortMode>(() => {
    if (params.has("ordem")) return urlFilters.ordem;
    try {
      const saved = sessionStorage.getItem("agenda:sort");
      return saved === "sport" || saved === "time" ? saved : "time";
    } catch {
      return "time";
    }
  });
  const [channel, setChannelState] = useState<string | null>(() => {
    if (params.has("canal")) return urlFilters.canal;
    try { return sessionStorage.getItem("agenda:channel"); } catch { return null; }
  });
  const [onlyMine, setOnlyMine] = useState<boolean>(() => {
    if (params.has("meus")) return !!urlFilters.meus;
    try { return sessionStorage.getItem("agenda:meus") === "1"; } catch { return false; }
  });
  const { prefs: followPrefs } = useMeuCanal();
  const [team, setTeam] = useState(() => urlFilters.time);
  const [competition, setCompetition] = useState(() => urlFilters.competicao);
  // Canais/esportes colapsados atrás do botão "Filtros" no mobile;
  // abre de início se já houver filtro extra ativo (URL/sessão), para
  // o usuário ver o que está filtrando. No desktop fica sempre visível.
  const [filtersOpen, setFiltersOpen] = useState(
    () => channel !== null || filter !== "all",
  );

  // Altura real da barra de filtros fixa: os cabeçalhos de seção grudam
  // logo abaixo dela (--agenda-sticky-offset = navbar 54px + barra). A
  // altura varia com "Filtros" aberto/fechado e mobile/desktop, por isso
  // é medida com ResizeObserver em vez de valor fixo.
  const [filterBarHeight, setFilterBarHeight] = useState(0);
  const filterBarRoRef = useRef<ResizeObserver | null>(null);
  // Callback ref: a barra só monta depois do carregamento, então a
  // observação precisa começar quando o elemento aparece.
  const filterBarRef = useCallback((el: HTMLDivElement | null) => {
    filterBarRoRef.current?.disconnect();
    filterBarRoRef.current = null;
    if (!el) return;
    setFilterBarHeight(el.offsetHeight);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setFilterBarHeight(el.offsetHeight));
    ro.observe(el);
    filterBarRoRef.current = ro;
  }, []);

  // Analytics simples (sem ranking público)
  const setStatus = useCallback((v: StatusFilter) => {
    setStatusState(v);
    track("agenda_filter_status", { status: v });
  }, []);
  const setSort = useCallback((v: SortMode) => {
    setSortState(v);
    track("agenda_sort_change", { sort: v });
  }, []);
  const setChannel = useCallback((v: string | null) => {
    setChannelState(v);
    track("agenda_filter_channel", { channel: v ?? "all" });
  }, []);
  const setFilter = useCallback((v: FilterValue) => {
    setFilterState(v);
    track("agenda_filter_sport", { sport: v });
  }, []);
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) return;
    const id = setTimeout(() => track("agenda_search", { query_length: q.length }), 800);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    try { sessionStorage.setItem("agenda:sort", sort); } catch { /* noop */ }
  }, [sort]);
  useEffect(() => {
    try { sessionStorage.setItem("agenda:meus", onlyMine ? "1" : "0"); } catch { /* noop */ }
  }, [onlyMine]);
  useEffect(() => {
    try { sessionStorage.setItem("agenda:sport", filter); } catch { /* noop */ }
  }, [filter]);
  useEffect(() => {
    try { sessionStorage.setItem("agenda:status", status); } catch { /* noop */ }
  }, [status]);
  useEffect(() => {
    try {
      if (channel) sessionStorage.setItem("agenda:channel", channel);
      else sessionStorage.removeItem("agenda:channel");
    } catch { /* noop */ }
  }, [channel]);

  // Espelha os filtros na URL (replace, sem empilhar histórico) para o
  // link copiado abrir já filtrado. Preserva ?date; só escreve quando
  // a URL realmente difere do estado, para não entrar em loop com o
  // setParams do goToDate nem com a limpeza defensiva de ?date.
  useEffect(() => {
    const current = new URLSearchParams(params);
    const next = serializeAgendaUrlFilters({
      esporte: filter,
      status,
      ordem: sort,
      canal: channel,
      q: search,
      time: team,
      competicao: competition,
      meus: onlyMine,
    });
    const dateParam = current.get("date");
    if (dateParam) next.set("date", dateParam);
    if (next.toString() !== current.toString()) {
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, status, sort, channel, search, team, competition, onlyMine]);

  // Defensive cleanup: drop ?date fora da janela ontem..+7 (ou malformado).
  useEffect(() => {
    if (rawDate && (!isValidDateParam(rawDate) || !dateIsAllowed)) {
      const next = new URLSearchParams(params);
      next.delete("date");
      setParams(next, { replace: true });
    }
  }, [rawDate, dateIsAllowed, params, setParams]);

  const scheduleDates = useMemo(() => allowedScheduleDates(today), [today]);
  const gamesQuery = useAllDailyGamesRange(scheduleDates);
  const { isLoading, isError, isFetching, dataUpdatedAt, refetch } = gamesQuery;
  // Dia esportivo: a visão do dia inclui o jogo das 00:00 arquivado no
  // dia anterior, que acontece à 00:00 deste dia.
  const rawGames = useMemo(() => (gamesQuery.data ?? []).filter((game) => belongsToDayView(game, date)), [gamesQuery.data, date]);
  const countsByDate = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const d of scheduleDates) {
      counts[d] = dedupGames(
        (gamesQuery.data ?? []).filter(
          (g) => belongsToDayView(g, d) && !g.archived && g.active,
        ),
      ).length;
    }
    return counts;
  }, [gamesQuery.data, scheduleDates]);
  const tomorrowCount = countsByDate[tomorrow] ?? 0;
  const dayNavItems = useMemo(
    () => visibleDayNavItems(today, countsByDate),
    [today, countsByDate],
  );

  const games = useMemo(
    () => dedupGames((rawGames ?? []).filter((g) => !g.archived && g.active)),
    [rawGames]
  );

  // Tick a cada 20s para manter status ao vivo / minuto fresco
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 20000);
    return () => clearInterval(id);
  }, []);

  const isToday = date === today;

  // Status por jogo (recalculado a cada tick)
  const statusById = useMemo(() => {
    const m = new Map<string, ReturnType<typeof getGameStatus>>();
    for (const g of games) m.set(g.id, getGameStatus(g));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games, isToday, tick]);

  const liveGames = useMemo(
    () => games.filter((g) => statusById.get(g.id) === "live"),
    [games, statusById],
  );

  // "Em breve" = tudo que ainda vai começar (próximos primeiro)
  const matchesStatus = useCallback(
    (g: DailyGame, wanted: StatusFilter) => {
      if (wanted === "all") return true;
      const s = statusById.get(g.id);
      if (wanted === "soon") return s === "soon" || s === "upcoming";
      return s === wanted;
    },
    [statusById],
  );

  const statusCounts = useMemo(() => {
    const c: Record<StatusFilter, number> = { all: games.length, live: 0, soon: 0, ended: 0 };
    for (const g of games) {
      if (matchesStatus(g, "live")) c.live++;
      else if (matchesStatus(g, "soon")) c.soon++;
      else if (matchesStatus(g, "ended")) c.ended++;
    }
    return c;
  }, [games, matchesStatus]);

  // Canais: agrupa pelo nome oficial (regra central), para ESPN2/ESPN 2 virarem um chip só
  const { data: channelMappings } = useChannelMappings();
  // Aliases cadastrados por canal (para a busca achar "PFC" → Premiere)
  const aliasKeysByMappingId = useMemo(() => {
    const m = new Map<string, string[]>();
    channelMappings?.forEach((mapping, key) => {
      const arr = m.get(mapping.id) ?? [];
      arr.push(key);
      m.set(mapping.id, arr);
    });
    return m;
  }, [channelMappings]);
  const allRangeGames = useMemo(
    () =>
      dedupGames(
        (gamesQuery.data ?? []).filter((g) => !g.archived && g.active),
      ),
    [gamesQuery.data],
  );
  const channelInfoById = useMemo(() => {
    const m = new Map<string, { keys: Set<string>; text: string }>();
    for (const g of allRangeGames) {
      const resolved = resolveChannels(g.channels, channelMappings);
      const keys = new Set<string>();
      const parts: string[] = [];
      for (const r of resolved) {
        if (r.key) keys.add(r.key);
        parts.push(r.name, r.input, r.key);
        if (r.mapping) {
          for (const k of aliasKeysByMappingId.get(r.mapping.id) ?? []) {
            keys.add(k);
            parts.push(k);
          }
        }
      }
      m.set(g.id, { keys, text: norm(parts.filter(Boolean).join(" ")) });
    }
    return m;
  }, [allRangeGames, channelMappings, aliasKeysByMappingId]);
  const channelOptions = useMemo(() => {
    const counts = new Map<string, ChannelFilterOption>();
    for (const g of games) {
      for (const r of resolveChannels(g.channels, channelMappings)) {
        if (!r.key) continue;
        const cur = counts.get(r.key);
        if (cur) cur.count++;
        else
          counts.set(r.key, {
            key: r.key,
            name: r.name,
            count: 1,
            short: r.mapping?.short ?? null,
            sortOrder: r.mapping?.sort_order ?? null,
          });
      }
    }
    // Mais jogos hoje primeiro; empate pela ordem manual do admin.
    return sortChannelFilterOptions([...counts.values()], 14);
  }, [games, channelMappings]);

  // Pipeline de filtros: busca → status → canal → time → competição → esporte
  const filtered = useMemo(() => {
    const q = norm(search);
    const teamQ = norm(team);
    const compQ = norm(competition);
    // Chave do canal buscado ("ESPN2" → espn2, "Sportv" → sportv, alias "PFC" → premiere)
    const qChannelKey = q ? resolveChannel(search, channelMappings).key : "";
    return games.filter((g) => {
      if (onlyMine && !matchesFollowed({ ...g, sport: detectedSport(g) }, followPrefs)) return false;
      if (!matchesStatus(g, status)) return false;
      const info = channelInfoById.get(g.id);
      if (channel && !(info?.keys.has(channel) ?? false)) return false;
      if (teamQ && !norm(`${g.home_team} ${g.away_team ?? ""}`).includes(teamQ)) return false;
      if (compQ && !norm(g.competition).includes(compQ)) return false;
      if (q) return gameMatchesSearch(g, search, info, qChannelKey);
      return true;
    });
  }, [games, search, status, channel, team, competition, matchesStatus, channelInfoById, channelMappings, onlyMine, followPrefs]);

  // Busca entre dias (Lote B): jogo de amanhã buscado hoje aparece
  // aqui, com o dia nomeado, em vez de "não encontrado" falso.
  const otherDayMatches = useMemo(() => {
    if (!normalizeSearchText(search)) return [];
    const qChannelKey = resolveChannel(search, channelMappings).key;
    const gamesByDate = scheduleDates.map((d) => ({
      date: d,
      games: dedupGames(allRangeGames.filter((g) => belongsToDayView(g, d))),
    }));
    return findMatchesInOtherDays(gamesByDate, date, search, channelInfoById, qChannelKey);
  }, [search, scheduleDates, allRangeGames, date, channelInfoById, channelMappings]);

  const goToDateKeepingSearch = (newDate: string) => {
    if (!isAllowedScheduleDate(newDate, today)) return;
    const next = new URLSearchParams(params);
    if (newDate === today) next.delete("date");
    else next.set("date", newDate);
    setParams(next, { replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const grouped = useMemo(
    () => groupGamesBySport(filtered, statusById),
    [filtered, statusById],
  );

  const allHighlights = useMemo(() => curateHighlights(games, 6), [games]);
  const highlights = useMemo(() => {
    if (filter === "all" || filter === "live") return allHighlights;
    return allHighlights.filter((h) => detectedSport(h.game) === filter);
  }, [allHighlights, filter]);

  const sportsSorted = useMemo(() => {
    return Object.keys(grouped).sort((a, b) => {
      const ia = SPORT_ORDER.indexOf(a);
      const ib = SPORT_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [grouped]);

  const countsBySport = useMemo(() => {
    const out: Record<string, number> = {};
    for (const s of sportsSorted) out[s] = grouped[s].length;
    return out;
  }, [sportsSorted, grouped]);

  const total = games.length;
  const dateObj = midnightInSaoPaulo(date);
  const titleLabel = agendaTitleFor(
    dayOffset,
    format(dateObj, "EEEE", { locale: ptBR }),
  );
  const subtitle = (() => {
    const d = format(dateObj, "EEEE, dd 'de' MMMM", { locale: ptBR });
    return d.charAt(0).toUpperCase() + d.slice(1);
  })();

  const resetFilters = useCallback(() => {
    setFilterState("all");
    setSearch("");
    setStatusState("all");
    setChannelState(null);
    setTeam("");
    setCompetition("");
    setOnlyMine(false);
  }, []);

  const copyFilteredLink = useCallback(async () => {
    const url = buildFilteredAgendaUrl(
      window.location.origin,
      window.location.pathname,
      {
        esporte: filter,
        status,
        ordem: sort,
        canal: channel,
        q: search,
        time: team,
        competicao: competition,
        meus: onlyMine,
      },
      params.get("date"),
    );
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link filtrado copiado!");
    } catch {
      // Fallback para navegadores sem acesso ao clipboard.
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      toast.success("Link filtrado copiado!");
    }
  }, [filter, status, sort, channel, search, team, competition, onlyMine, params]);

  const goToDate = (newDate: string) => {
    if (!isAllowedScheduleDate(newDate, today)) return;
    const next = new URLSearchParams(params);
    if (newDate === today) next.delete("date");
    else next.set("date", newDate);
    // Filtros persistem entre dias (esporte/status/canal/busca/só
    // meus): trocar de dia não limpa nada — quem limpa é o botão
    // "Limpar filtros" (resetFilters).
    setParams(next, { replace: true });
  };

  // Sport chip "live" é redundante com status; mapeia para o status.
  const handleSportFilter = (v: FilterValue) => {
    if (v === "live") {
      setStatus("live");
      setFilter("all");
    } else {
      setFilter(v);
    }
  };

  const visibleSports: string[] =
    filter === "all" || filter === "live" ? sportsSorted : [filter];

  const visibleGames = useMemo(
    () => sortByEffectiveStart(visibleSports.flatMap((s) => grouped[s] ?? [])),
    [visibleSports, grouped],
  );

  const hasActiveFilters = !!search || status !== "all" || !!channel || filter !== "all" || !!team || !!competition || onlyMine;
  const nothingMatches = !isLoading && total > 0 && visibleGames.length === 0;
  // Com filtros ativos, o carrossel sai do caminho para a lista aparecer logo
  const showHighlights = isToday && !hasActiveFilters && highlights.length > 0;
  const updatedLabel = useMemo(() => {
    if (!dataUpdatedAt) return "";
    const minutes = Math.max(0, Math.floor((Date.now() - dataUpdatedAt) / 60_000));
    return minutes < 1 ? "Atualizado agora" : `Atualizado há ${minutes} min`;
  }, [dataUpdatedAt, tick]);

  // Na ordenação por esporte, o alvo do botão "Agora" é a primeira seção
  // (na ordem exibida) com jogo ao vivo; sem ao vivo, a primeira com jogo
  // ainda por começar. Sem nenhum dos dois, o botão não aparece.
  const agoraSport = useMemo(() => {
    if (!isToday || sort !== "sport") return null;
    const withStatus = (wanted: string[]) =>
      visibleSports.find((s) =>
        (grouped[s] ?? []).some((g) => wanted.includes(statusById.get(g.id) ?? "")),
      );
    return withStatus(["live"]) ?? withStatus(["soon", "upcoming"]) ?? null;
  }, [isToday, sort, visibleSports, grouped, statusById]);

  const myGamesOfDay = useMemo(
    () => games.filter((g) => matchesFollowed({ ...g, sport: detectedSport(g) }, followPrefs)),
    [games, followPrefs],
  );

  // Compartilhar a lista do dia como texto de WhatsApp (mesmo formato
  // que o admin gera), respeitando os filtros ativos. Web Share
  // quando disponível; senão copia para a área de transferência.
  const shareDayList = useCallback(
    async (list: DailyGame[], emptyMessage: string) => {
      const text = buildDayText(list, date, window.location.origin);
      if (!text) {
        toast.info(emptyMessage);
        return;
      }
      if (typeof navigator !== "undefined" && "share" in navigator) {
        try {
          await navigator.share({ text });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
          // Cai para copiar abaixo.
        }
      }
      const ok = await safeCopy(text);
      if (ok) toast.success("Lista copiada — cole no WhatsApp!");
      else toast.error("Não foi possível copiar a lista.");
    },
    [date],
  );

  // "Em outros dias": resultados da busca fora do dia selecionado.
  // Renderiza logo abaixo da barra fixa de filtros (visível enquanto
  // digita na busca fixa) e, quando a barra não está na tela
  // (carregando/dia vazio), no topo — nunca nos dois lugares.
  const crossDaySection = otherDayMatches.length > 0 ? (
      <section className="mt-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3" aria-label="Resultados em outros dias">
        <h2 className="text-xs font-bold uppercase tracking-wider text-white/70">
          Em outros dias
        </h2>
        <ul className="mt-2 space-y-1">
          {otherDayMatches.flatMap(({ date: matchDate, games: matches }) =>
            matches.slice(0, 5).map((g) => {
              const offset = Math.round(
                (Date.parse(`${matchDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000,
              );
              const dayLabel =
                offset === -1
                  ? "Ontem"
                  : offset === 1
                    ? "Amanhã"
                    : format(midnightInSaoPaulo(matchDate), "EEE dd/MM", { locale: ptBR });
              return (
                <li key={`${matchDate}-${g.id}`}>
                  <button
                    type="button"
                    onClick={() => goToDateKeepingSearch(matchDate)}
                    className="flex w-full min-h-11 items-center gap-2 rounded-xl px-2.5 text-left text-[13px] text-white/85 transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70"
                    aria-label={`Ver ${g.home_team}${g.away_team ? ` contra ${g.away_team}` : ""} ${dayLabel.toLowerCase()} às ${g.game_time.slice(0, 5)}`}
                  >
                    <span className="shrink-0 rounded-full bg-[#00ff87]/15 px-2 py-0.5 text-xs font-bold text-[#00ff87]">
                      {dayLabel}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{g.game_time.slice(0, 5)}</span>
                    <span className="min-w-0 truncate">
                      {g.away_team ? `${g.home_team} × ${g.away_team}` : g.home_team}
                      {g.competition ? <span className="text-white/70"> · {g.competition}</span> : null}
                    </span>
                  </button>
                </li>
              );
            }),
          )}
        </ul>
      </section>
  ) : null;

  return (
    <div
      className="mx-auto w-full max-w-[460px] md:max-w-[1100px] px-4 md:px-6 pt-4 pb-6 text-white"
      style={
        {
          "--agenda-sticky-offset": `${54 + filterBarHeight}px`,
        } as CSSProperties
      }
    >
      {/* Título + navegação de dias */}
      <div className="mb-4">
        <div className="flex items-end justify-between gap-2">
          <h1
            className="text-[34px] md:text-[48px] leading-[0.9] tracking-tight"
            style={{ fontFamily: "Bebas Neue, sans-serif", color: "#00ff87" }}
          >
            {titleLabel}
          </h1>
        </div>
        <nav
          className="-mx-4 px-4 mt-3 flex items-center gap-2 overflow-x-auto scrollbar-none"
          aria-label="Escolher dia da programação"
        >
          {dayNavItems.map((item) => {
            const active = item.date === date;
            const label =
              item.offset === -1
                ? "Ontem"
                : item.offset === 0
                  ? "Hoje"
                  : item.offset === 1
                    ? "Amanhã"
                    : format(midnightInSaoPaulo(item.date), "EEE dd/MM", { locale: ptBR });
            return (
              <button
                key={item.date}
                type="button"
                onClick={() => goToDate(item.date)}
                aria-pressed={active}
                aria-label={`${label}, ${item.count} ${item.count === 1 ? "jogo" : "jogos"}`}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold uppercase tracking-wider transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70 ${
                  active
                    ? "border-transparent bg-[#00ff87] text-[#07080a]"
                    : "border-white/12 bg-white/[0.05] text-white hover:bg-white/10"
                }`}
              >
                {label}
                <span
                  className="rounded-full px-1.5 text-xs font-bold tabular-nums"
                  style={{
                    background: active ? "rgba(7,8,10,0.18)" : "rgba(255,255,255,0.10)",
                  }}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>
        {/* Busca única: a da barra fixa (ScheduleToolbar), que gruda
            abaixo da navbar ao rolar. Sem campo duplicado no topo. */}
        {/* "Em outros dias" mora abaixo da barra fixa (ver crossDaySection). */}
        {(!isLoading && total > 0) ? null : crossDaySection}
        <p className="text-[13px] text-white/70 mt-2">
          {subtitle} ·{" "}
          <span className="text-white font-semibold">
            {total} {total === 1 ? "jogo" : "jogos"}
          </span>
          {liveGames.length > 0 && (
            <>
              {" · "}
              <span className="text-[#ff3b3b] font-bold">{liveGames.length} ao vivo</span>
            </>
          )}
          {" · "}
          <span className="text-white/65">Horário de Brasília</span>
        </p>
        <div className="mt-2 flex min-h-11 items-center justify-between gap-2" role="status" aria-live="polite">
          <span className="text-xs text-white/65">{updatedLabel}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            disabled={isFetching}
            className="min-h-11 min-w-11 rounded-full text-white/70 hover:bg-white/10"
            aria-label="Atualizar programação"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
          </Button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            aria-pressed={onlyMine}
            aria-label="Mostrar só os jogos do que você segue"
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70 ${
              onlyMine
                ? "border-transparent bg-[#00ff87] text-[#07080a]"
                : "border-white/12 bg-white/[0.05] text-white hover:bg-white/10"
            }`}
          >
            <Star className="h-4 w-4" aria-hidden />
            Só meus jogos
            {hasAnyFollow(followPrefs) && (
              <span className="rounded-full bg-black/15 px-1.5 text-xs tabular-nums">
                {myGamesOfDay.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              void shareDayList(visibleGames, "Nenhum jogo na lista para compartilhar.")
            }
            aria-label="Compartilhar lista do dia como texto"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3.5 text-xs font-bold text-white transition hover:bg-white/10 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70"
          >
            <Share2 className="h-4 w-4" aria-hidden />
            Compartilhar lista
          </button>
          {hasAnyFollow(followPrefs) && (
            <button
              type="button"
              onClick={() =>
                void shareDayList(
                  myGamesOfDay,
                  "Nenhum jogo do que você segue neste dia.",
                )
              }
              aria-label="Copiar só os meus jogos como texto"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3.5 text-xs font-bold text-white transition hover:bg-white/10 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70"
            >
              Copiar só meus jogos
            </button>
          )}
        </div>
      </div>

      <HomeCampaignBanner banners={campaignBanners} />

      {isError && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3" role="alert">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <p className="flex-1 text-xs text-white/85">
            {gamesQuery.data && gamesQuery.data.length > 0
              ? "Não foi possível buscar a atualização. A última programação carregada continua disponível."
              : "A conexão está lenta e a programação não carregou. Tente novamente em instantes."}
          </p>
          <Button type="button" variant="ghost" onClick={() => refetch()} className="min-h-11 px-3 text-xs font-bold text-primary">Tentar novamente</Button>
        </div>
      )}

      {isLoading && <AgendaSkeleton />}

      {/* Filtros ativos (Lote 2.1): fora do bloco `total > 0`, para
          aparecerem também com a agenda vazia. Antes, chips e botão
          de copiar link só renderizavam quando havia jogos, então um
          link como ?time=Palmeiras com 0 jogos não mostrava filtro
          nenhum. Não duplica: o bloco antigo dentro de `total > 0`
          foi removido. */}
      {!isLoading && (team || competition || filter !== "all") && (
        <div className="flex flex-wrap items-center gap-2 mb-4" aria-label="Filtros do link">
          {filter !== "all" && (
            <button
              type="button"
              onClick={() => setFilter("all")}
              aria-label={`Remover filtro de esporte ${filter === "live" ? "Ao vivo" : sportLabelFor(filter)}`}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-bold bg-primary/15 text-primary border border-primary/30 active:scale-95 transition"
            >
              Esporte: {filter === "live" ? "Ao vivo" : sportLabelFor(filter)} ✕
            </button>
          )}
          {team && (
            <button
              type="button"
              onClick={() => setTeam("")}
              aria-label={`Remover filtro de time ${team}`}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-bold bg-primary/15 text-primary border border-primary/30 active:scale-95 transition"
            >
              Time: {team} ✕
            </button>
          )}
          {competition && (
            <button
              type="button"
              onClick={() => setCompetition("")}
              aria-label={`Remover filtro de competição ${competition}`}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-bold bg-primary/15 text-primary border border-primary/30 active:scale-95 transition"
            >
              Competição: {competition} ✕
            </button>
          )}
        </div>
      )}
      {!isLoading && hasActiveFilters && (
        <div className="mb-4">
          <button
            type="button"
            onClick={copyFilteredLink}
            className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-full text-xs font-bold bg-white/[0.06] text-white/80 border border-white/10 hover:bg-white/10 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span aria-hidden>🔗</span> Copiar link filtrado
          </button>
        </div>
      )}

      {!isLoading && total === 0 && (
        <EmptyDayState
          isToday={isToday}
          dayOffset={dayOffset}
          tomorrowCount={tomorrowCount}
          onSeeTomorrow={isToday && tomorrowCount > 0 ? () => goToDate(tomorrow) : undefined}
          onSeeToday={!isToday ? () => goToDate(today) : undefined}
        />
      )}

      {!isLoading && total > 0 && (
        <>
          <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-6 md:items-start">
            <div className="min-w-0">
              {isToday && liveGames.length > 0 && <LiveHeroCard games={liveGames} />}

              {isToday && liveGames.length === 0 && (
                <section
                  className="mb-5 rounded-2xl border px-4 py-3.5 flex items-center gap-3"
                  style={{
                    background: "linear-gradient(135deg, rgba(255,255,255,0.04) 0%, rgba(13,13,13,0.6) 100%)",
                    borderColor: "rgba(255,255,255,0.08)",
                  }}
                  aria-label="Sem jogos ao vivo agora"
                >
                  <div
                    className="shrink-0 w-10 h-10 rounded-full flex items-center justify-center"
                    style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
                  >
                    <Radio className="w-4 h-4 text-white/70" strokeWidth={2.2} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className="text-[15px] uppercase tracking-wide leading-none text-white/85"
                      style={{ fontFamily: "Bebas Neue, sans-serif" }}
                    >
                      Sem jogos ao vivo agora
                    </p>
                    {allHighlights.length > 0 ? (
                      <p className="text-[12px] text-white/70 mt-1.5 flex items-center gap-1 truncate">
                        <Clock className="w-3 h-3 shrink-0" />
                        Próximo:{" "}
                        <span className="text-white/85 font-semibold tabular-nums">
                          {allHighlights[0].game.game_time.slice(0, 5)}
                        </span>
                        <span className="truncate">
                          · {allHighlights[0].game.away_team
                            ? `${allHighlights[0].game.home_team} × ${allHighlights[0].game.away_team}`
                            : allHighlights[0].game.home_team}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[12px] text-white/70 mt-1.5">Confira a programação completa abaixo.</p>
                    )}
                  </div>
                </section>
              )}
            </div>
            <div className="min-w-0">
              {showHighlights && <HighlightsCarousel highlights={highlights} />}
            </div>
          </div>

          {/* Barra de filtros fixa: busca + status grudam abaixo da
              navbar (54px) ao rolar; canais/esportes ficam atrás do
              botão "Filtros" no mobile. Fundo sólido para o conteúdo
              não vazar por trás. */}
          <div
            ref={filterBarRef}
            className="sticky top-[54px] z-40 -mx-4 px-4 md:-mx-6 md:px-6 pt-2 pb-2.5 bg-background border-b border-white/[0.06] shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
          >
            <ScheduleToolbar
              search={search}
              onSearch={setSearch}
              status={status}
              onStatus={setStatus}
              statusCounts={statusCounts}
              sort={sort}
              onSort={setSort}
              channels={channelOptions.map((c) => ({ name: c.name, count: c.count, key: c.key, short: c.short }))}
              channel={channel}
              onChannel={setChannel}
              filtersOpen={filtersOpen}
              onToggleFilters={() => setFiltersOpen((v) => !v)}
              extraFilterCount={(channel ? 1 : 0) + (filter !== "all" ? 1 : 0)}
            />

            {(sportsSorted.length > 1 || filter !== "all") && (
              <div
                id="programacao-filtro-esportes"
                className={`mt-2.5 ${filtersOpen ? "" : "hidden md:block"}`}
              >
                <SportFilterBar
                  active={filter}
                  onChange={handleSportFilter}
                  totalCount={filtered.length}
                  liveCount={0}
                  countsBySport={countsBySport}
                  sportOrder={sportsSorted}
                  filtersOpen={filtersOpen}
                />
              </div>
            )}
          </div>

          {crossDaySection}

          <div className="mt-4">
            {sort === "sport"
              ? visibleSports.map((sport) => (
                  <SportSection
                    key={sport}
                    sport={sport}
                    games={grouped[sport] ?? []}
                    agoraTarget={sport === agoraSport}
                    showActions={dayOffset >= 0}
                  />
                ))
              : <TimeSection
                  games={visibleGames}
                  statusById={statusById}
                  showActions={dayOffset >= 0}
                  collapseEnded={dayOffset >= 0 && status !== "ended" && !search.trim()}
                />}
          </div>

          <AgoraButton enabled={isToday} />

          {nothingMatches && (
            <div
              className="text-center py-12 px-4 rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] md:max-w-[560px] md:mx-auto"
              role="status"
            >
              <SearchX className="w-8 h-8 mx-auto mb-3 text-white/65" aria-hidden />
              <p className="text-white/85 text-[15px] font-semibold">Nenhum jogo encontrado para esse filtro.</p>
              <p className="text-white/70 text-[12.5px] mt-1">
                {onlyMine && !hasAnyFollow(followPrefs)
                  ? "Você ainda não segue nada. Toque em Seguir num jogo (menu ⋯) ou no cabeçalho do esporte e seus jogos aparecem aqui."
                  : onlyMine
                    ? "Nenhum jogo do que você segue neste dia com esses filtros."
                    : status === "live"
                  ? "Nenhum jogo ao vivo neste momento."
                  : status === "soon"
                    ? "Nenhum jogo ainda por começar hoje."
                    : status === "ended"
                      ? "Nenhum jogo encerrado até agora."
                      : "Tente outro termo, canal ou esporte."}
              </p>
              {hasActiveFilters && (
                <button
                  onClick={resetFilters}
                  className="mt-4 min-h-11 px-5 rounded-full bg-[#00ff87] text-[#07080a] text-sm font-bold active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          )}

          <p className="text-center text-xs text-white/65 mt-4 mb-4">
            Todos os horários no Horário de Brasília (GMT-3)
          </p>

          {campaignBanners.length === 0 && (
            <div className="mt-4 mb-2 md:max-w-[560px] md:mx-auto">
              <PremiumCTA from="programacao-bottom" />
            </div>
          )}
        </>
      )}

      <style>{`
        .scrollbar-none::-webkit-scrollbar { display: none; }
      `}</style>
    </div>
  );
};

export default ProgramacaoTab;
