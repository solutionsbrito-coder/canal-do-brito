/**
 * Textos prontos dinâmicos e honestos (Admin › WhatsApp) + divulgação de
 * uma novidade.
 *
 * Antes os textos prontos eram estáticos e prometiam o que não existe:
 * "lançamentos do dia", "novidades recém-adicionadas", "ao vivo agora"
 * mesmo sem jogo rolando, "jogos de hoje atualizados" mesmo com a agenda
 * vazia. Agora cada texto é montado a partir dos dados já carregados na
 * página (jogos da data selecionada + novidades ativas):
 *  - contagens reais (mesma regra do compositor: `prepareGames` — sem
 *    arquivados/inativos/duplicados);
 *  - "ao vivo" só quando há jogo na janela ao vivo de hoje;
 *  - "da semana" só para novidades criadas nos últimos 7 dias;
 *  - dado ausente = linha omitida (nunca inventada); sem conteúdo, o
 *    texto diz isso e o cartão fica indisponível para copiar/enviar.
 */
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { DailyGame } from "@/hooks/useDailyGames";
import type { NewsRelease } from "@/hooks/useNewsReleases";
import { getGameStatus, midnightInSaoPaulo, type GameStatus } from "@/lib/gameUtils";
import { prepareGames, matchupLine } from "@/lib/whatsappFormats";
import { escapeWppMarkdown } from "@/lib/whatsappText";
import type { PublicTab } from "@/lib/utils";

export interface ReadyText {
  id: string;
  label: string;
  tab?: PublicTab;
  /** Texto com `LINK_PLACEHOLDER` (substituído pelo link rastreado). */
  text: string;
  /** Quando presente, copiar/enviar ficam desabilitados com este motivo. */
  unavailableReason?: string;
}

export interface ReadyTextsInput {
  /** Jogos da data selecionada (undefined = ainda carregando). */
  games: DailyGame[] | undefined;
  /** Data selecionada no admin (YYYY-MM-DD). */
  dateStr: string;
  /** Hoje em São Paulo (YYYY-MM-DD). */
  todayStr: string;
  /** Novidades ativas/visíveis (undefined = ainda carregando). */
  news: NewsRelease[] | undefined;
  /** "Agora" — injetável para testes (janela de 7 dias das novidades). */
  now?: Date;
  /** Resolver de status — injetável para testes. */
  statusOf?: (g: DailyGame) => GameStatus;
}

const WEEK_MS = 7 * 24 * 3600 * 1000;
const MAX_HIGHLIGHTS = 3;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Mais recentes primeiro (created_at desc; sem data vai para o fim). */
export function sortNewestFirst<T extends { created_at?: string | null }>(items: T[]): T[] {
  const t = (s: string | null | undefined) => {
    const ms = s ? new Date(s).getTime() : NaN;
    return Number.isNaN(ms) ? -Infinity : ms;
  };
  return [...items].sort((a, b) => t(b.created_at) - t(a.created_at));
}

const gameLine = (g: DailyGame) => {
  const time = (g.game_time || "").slice(0, 5);
  const comp = g.competition?.trim() ? ` (${escapeWppMarkdown(g.competition.trim())})` : "";
  return `${time && time !== "00:00" ? `${time} - ` : ""}${matchupLine(g)}${comp}`;
};

const newsTitleLine = (n: NewsRelease) =>
  `- ${n.content_type === "movie" ? "🎬" : "📺"} ${escapeWppMarkdown(n.title.trim())}${n.year ? ` (${n.year})` : ""}`;

export function buildReadyTexts(input: ReadyTextsInput): ReadyText[] {
  const { dateStr, todayStr } = input;
  const now = input.now ?? new Date();
  const statusOf = input.statusOf ?? ((g: DailyGame) => getGameStatus(g));
  const isToday = dateStr === todayStr;
  const isPast = dateStr < todayStr;
  const weekday = format(midnightInSaoPaulo(dateStr), "EEEE", { locale: ptBR });
  const weekdayCap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  const [, m, d] = dateStr.split("-");
  const dateLabel = `${weekdayCap}, ${d}/${m}`;
  const whenLabel = isToday ? "hoje" : isPast ? `em ${d}/${m}` : weekday;

  const gamesKnown = input.games !== undefined;
  const games = prepareGames(input.games ?? []);
  const live = isToday ? games.filter((g) => statusOf(g) === "live") : [];
  const upcoming = games.filter((g) => {
    const s = statusOf(g);
    return s === "soon" || s === "upcoming";
  });
  // Destaques = ao vivo primeiro, depois os próximos por horário (a lista
  // já vem ordenada por horário de prepareGames). Sem inventar "destaque"
  // editorial: é só o que está rolando / vem a seguir.
  const highlights = [...live, ...upcoming].slice(0, MAX_HIGHLIGHTS);
  const highlightLabel = live.length > 0 && highlights.every((g) => live.includes(g))
    ? "🔴 Ao vivo agora:"
    : upcoming.length > 0
      ? "⏭️ Próximos jogos:"
      : "⚽ Jogos do dia:";

  const newsKnown = input.news !== undefined;
  const news = sortNewestFirst(input.news ?? []);
  const recentNews = news.filter((n) => {
    const ms = n.created_at ? new Date(n.created_at).getTime() : NaN;
    return !Number.isNaN(ms) && now.getTime() - ms <= WEEK_MS && ms <= now.getTime();
  });

  const gamesCountLine = gamesKnown
    ? games.length > 0
      ? `⚽ ${games.length} ${plural(games.length, "jogo", "jogos")} ${whenLabel}${live.length > 0 ? ` · 🔴 ${live.length} ao vivo agora` : ""}`
      : `⚽ Nenhum jogo publicado ${whenLabel} ainda.`
    : null;
  const newsCountLine = newsKnown && news.length > 0
    ? `🍿 ${news.length} ${plural(news.length, "novidade", "novidades")} de filmes e séries no catálogo`
    : null;

  /* 1. Geral do dia ---------------------------------------------------- */
  const geralLines = [`📺 *Programação ${isToday ? "de Hoje" : `de ${weekdayCap}`} — Canal do Brito*`, "", `📅 ${dateLabel}`];
  if (gamesCountLine) geralLines.push(gamesCountLine);
  if (newsCountLine) geralLines.push(newsCountLine);
  if (highlights.length > 0) {
    geralLines.push("", highlightLabel, ...highlights.map(gameLine));
  }
  geralLines.push("", "Confira horários e canais na agenda:", "👉 LINK_PLACEHOLDER");
  const geral: ReadyText = {
    id: "geral",
    label: "📺 Geral do Dia",
    text: geralLines.join("\n"),
    unavailableReason: gamesKnown && games.length === 0 && newsKnown && news.length === 0
      ? "Sem jogos publicados nesta data e sem novidades ativas."
      : undefined,
  };

  /* 2. Jogos ------------------------------------------------------------ */
  const jogosLines = [
    `⚽ *Jogos ${isToday ? "de Hoje" : `de ${weekdayCap}`}*`,
    "",
    `📅 ${dateLabel}`,
  ];
  if (gamesKnown && games.length > 0) {
    jogosLines.push(`São ${games.length} ${plural(games.length, "jogo", "jogos")} na agenda${live.length > 0 ? `, ${live.length} ao vivo agora` : ""}.`);
    if (highlights.length > 0) jogosLines.push("", highlightLabel, ...highlights.map(gameLine));
    jogosLines.push("", "Veja horários e canais de todos:", "👉 LINK_PLACEHOLDER");
  } else if (gamesKnown) {
    jogosLines.push(`Ainda não há jogos publicados ${whenLabel}.`, "", "👉 LINK_PLACEHOLDER");
  } else {
    jogosLines.push("Confira horários, canais e os próximos jogos na agenda:", "👉 LINK_PLACEHOLDER");
  }
  const jogos: ReadyText = {
    id: "jogos",
    label: "⚽ Jogos",
    tab: "schedule",
    text: jogosLines.join("\n"),
    unavailableReason: gamesKnown && games.length === 0
      ? `Nenhum jogo publicado ${whenLabel} — nada para divulgar ainda.`
      : undefined,
  };

  /* 3. Entretenimento ---------------------------------------------------- */
  const entLines = ["🍿 *Filmes e Séries — Canal do Brito*", ""];
  if (newsKnown && news.length > 0) {
    entLines.push(
      `${news.length} ${plural(news.length, "novidade", "novidades")} no catálogo. ${recentNews.length > 0 ? "As mais recentes:" : "Em destaque no catálogo:"}`,
      ...news.slice(0, MAX_HIGHLIGHTS).map(newsTitleLine),
      "",
    );
  }
  entLines.push("Veja filmes, séries e novidades do catálogo:", "👉 LINK_PLACEHOLDER");
  const entretenimento: ReadyText = {
    id: "entretenimento",
    label: "🍿 Entretenimento",
    tab: "novidades",
    text: entLines.join("\n"),
    unavailableReason: newsKnown && news.length === 0
      ? "Nenhuma novidade ativa no catálogo no momento."
      : undefined,
  };

  /* 4. Ao vivo ------------------------------------------------------------ */
  let aovivo: ReadyText;
  if (live.length > 0) {
    aovivo = {
      id: "aovivo",
      label: "🔴 Ao Vivo",
      tab: "schedule",
      text: [
        `🔴 *Ao Vivo Agora — ${live.length} ${plural(live.length, "jogo", "jogos")} rolando*`,
        "",
        ...live.slice(0, 5).map(gameLine),
        "",
        "Veja onde assistir:",
        "👉 LINK_PLACEHOLDER",
      ].join("\n"),
    };
  } else {
    const reason = !gamesKnown
      ? undefined
      : !isToday
        ? "Ao vivo só vale para a programação de hoje."
        : "Nenhum jogo ao vivo neste momento.";
    aovivo = {
      id: "aovivo",
      label: "🔴 Ao Vivo",
      tab: "schedule",
      text: [
        "🔴 *Ao Vivo Agora*",
        "",
        isToday
          ? "Neste momento não há jogo ao vivo na agenda de hoje."
          : `A agenda selecionada é de ${d}/${m} — ao vivo só na programação de hoje.`,
        ...(upcoming.length > 0 && isToday
          ? ["", "⏭️ Próximos jogos:", ...upcoming.slice(0, MAX_HIGHLIGHTS).map(gameLine)]
          : []),
        "",
        "👉 LINK_PLACEHOLDER",
      ].join("\n"),
      unavailableReason: reason,
    };
  }

  /* 5. Novidades ---------------------------------------------------------- */
  let novidades: ReadyText;
  if (newsKnown && recentNews.length > 0) {
    novidades = {
      id: "novidades",
      label: "🆕 Novidades",
      tab: "novidades",
      text: [
        `🆕 *Novidades da Semana — ${recentNews.length} ${plural(recentNews.length, "título novo", "títulos novos")}*`,
        "",
        ...recentNews.slice(0, MAX_HIGHLIGHTS).map(newsTitleLine),
        "",
        "Confira no catálogo:",
        "👉 LINK_PLACEHOLDER",
      ].join("\n"),
    };
  } else if (newsKnown && news.length > 0) {
    // Nada entrou nos últimos 7 dias: não chamar de "da semana/recém".
    novidades = {
      id: "novidades",
      label: "🆕 Novidades",
      tab: "novidades",
      text: [
        "🆕 *Novidades do Catálogo*",
        "",
        ...news.slice(0, MAX_HIGHLIGHTS).map(newsTitleLine),
        "",
        "Confira no catálogo:",
        "👉 LINK_PLACEHOLDER",
      ].join("\n"),
    };
  } else {
    novidades = {
      id: "novidades",
      label: "🆕 Novidades",
      tab: "novidades",
      text: [
        "🆕 *Novidades do Catálogo*",
        "",
        newsKnown
          ? "Nenhuma novidade ativa no catálogo no momento."
          : "Filmes e séries em destaque no catálogo.",
        "",
        "👉 LINK_PLACEHOLDER",
      ].join("\n"),
      unavailableReason: newsKnown && news.length === 0
        ? "Nenhuma novidade ativa no catálogo no momento."
        : undefined,
    };
  }

  return [geral, jogos, entretenimento, aovivo, novidades];
}

/* ---------------------------------------------------------------------- */
/* Divulgar uma novidade (Admin › Novidades → Admin › WhatsApp)           */
/* ---------------------------------------------------------------------- */

/** Chave do handoff Novidades → compositor (sessionStorage, uso único). */
export const DIVULGAR_STORAGE_KEY = "admin:wppDivulgar";

const BADGE_HEADLINE: Record<string, string> = {
  novidade: "🔥 *Novidade no Canal do Brito*",
  lancamento: "🆕 *Lançamento no Canal do Brito*",
  nova_temporada: "📺 *Nova temporada no Canal do Brito*",
  estreia: "⭐ *Estreia no Canal do Brito*",
  exclusivo: "👑 *Exclusivo no Canal do Brito*",
};

/**
 * Texto de divulgação de UMA novidade, só com dados reais do item.
 * `{LINK}` é substituído pelo link rastreado no compositor. O dono
 * revisa/edita e envia manualmente — nada é enviado automaticamente.
 */
export function buildNovidadeWhatsAppText(item: NewsRelease): string {
  const lines = [BADGE_HEADLINE[item.badge_type] ?? "🆕 *Novidade no Canal do Brito*", ""];
  const typeEmoji = item.content_type === "movie" ? "🎬" : "📺";
  lines.push(`${typeEmoji} *${escapeWppMarkdown(item.title.trim())}*${item.year ? ` (${item.year})` : ""}`);
  const meta: string[] = [];
  if (item.rating != null && item.rating > 0) meta.push(`⭐ ${item.rating.toFixed(1)}`);
  if (item.genres?.trim()) meta.push(escapeWppMarkdown(item.genres.trim()));
  if (item.seasons) meta.push(`${item.seasons} ${plural(item.seasons, "temporada", "temporadas")}`);
  if (item.runtime) meta.push(`${Math.floor(item.runtime / 60)}h ${item.runtime % 60}min`);
  if (meta.length > 0) lines.push(meta.join(" · "));
  if (item.tagline?.trim()) lines.push("", `_${escapeWppMarkdown(item.tagline.trim())}_`);
  lines.push("", "Confira no catálogo:", "👉 {LINK}");
  return lines.join("\n");
}

export interface DivulgarPrefill {
  text: string;
  title: string;
}

/** Grava o prefill (lado Novidades). Retorna false se o storage falhar. */
export function storeDivulgarPrefill(
  storage: Pick<Storage, "setItem">,
  item: NewsRelease,
): boolean {
  try {
    const payload: DivulgarPrefill = { text: buildNovidadeWhatsAppText(item), title: item.title };
    storage.setItem(DIVULGAR_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

/**
 * Lê e APAGA o prefill (lado compositor): uso único, para um F5 ou uma
 * visita posterior ao WhatsApp não ressuscitar um texto velho.
 */
export function consumeDivulgarPrefill(
  storage: Pick<Storage, "getItem" | "removeItem">,
): DivulgarPrefill | null {
  let raw: string | null = null;
  try {
    raw = storage.getItem(DIVULGAR_STORAGE_KEY);
    if (raw) storage.removeItem(DIVULGAR_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DivulgarPrefill>;
    if (typeof parsed.text !== "string" || !parsed.text.trim()) return null;
    return { text: parsed.text, title: typeof parsed.title === "string" ? parsed.title : "" };
  } catch {
    return null;
  }
}
