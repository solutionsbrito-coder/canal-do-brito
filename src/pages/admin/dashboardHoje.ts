/**
 * Faixa "Hoje" do dashboard (Lote C, item 10): responde "tudo OK hoje?"
 * em segundos, consolidando números que antes estavam espalhados pelo
 * checklist de saúde, pelo painel de ativações e pelo cartão "Jogos Hoje".
 * Lógica pura/testável; o componente só busca os dados e renderiza.
 */

export type HojeStatus = "ok" | "warn" | "error" | "info" | "unknown";

export interface HojeItem {
  id: "agenda" | "live" | "overdue" | "channels-no-logo";
  status: HojeStatus;
  label: string;
  /** Número principal exibido (null = ainda não se sabe). */
  value: number | null;
  detail: string;
  route: string;
}

export interface HojeGameLike {
  active: boolean;
  archived?: boolean | null;
  publish_at?: string | null;
}

/**
 * Margem além do ciclo do job activate-scheduled (15 min): vencido há mais
 * que isto já deveria ter sido ativado. Espelha ACTIVATION_GRACE_MS de
 * UpcomingActivations (Lote A) — manter os dois em sincronia.
 */
export const OVERDUE_GRACE_MS = 20 * 60_000;

/** Conta agendados vencidos (publish_at no passado e ainda inativos). */
export function countOverdueScheduled(
  publishAts: readonly (string | null | undefined)[],
  now: number,
): { overdue: number; beyondGrace: number } {
  let overdue = 0;
  let beyondGrace = 0;
  for (const publishAt of publishAts) {
    if (!publishAt) continue;
    const t = new Date(publishAt).getTime();
    if (Number.isNaN(t) || t > now) continue;
    overdue += 1;
    if (now - t > OVERDUE_GRACE_MS) beyondGrace += 1;
  }
  return { overdue, beyondGrace };
}

export interface HojeInput {
  /** Jogos da programação de hoje; undefined = ainda a carregar. */
  todayGames: readonly HojeGameLike[] | undefined;
  /** Jogos ao vivo agora (calculado pelo componente via gameUtils). */
  liveCount: number | null;
  /** Agendados vencidos (todas as tabelas); null = leitura indisponível. */
  overdue: { overdue: number; beyondGrace: number } | null;
  /** Canais da agenda de hoje sem logo; null = mapeamentos indisponíveis. */
  channelsWithoutLogo: number | null;
  now: number;
}

export function buildHojeStrip(input: HojeInput): { items: HojeItem[]; tudoOk: boolean } {
  const { todayGames, liveCount, overdue, channelsWithoutLogo, now } = input;
  const items: HojeItem[] = [];

  // Agenda de hoje publicada?
  if (!todayGames) {
    items.push({
      id: "agenda", status: "unknown", label: "Jogos Hoje", value: null,
      detail: "a carregar…", route: "/admin/programacao",
    });
  } else {
    const active = todayGames.filter((g) => g.active && !g.archived).length;
    const scheduled = todayGames.filter(
      (g) => !g.active && g.publish_at && new Date(g.publish_at).getTime() > now,
    ).length;
    if (active > 0) {
      items.push({
        id: "agenda", status: "ok", label: "Jogos Hoje", value: active,
        detail: `agenda publicada${scheduled > 0 ? ` · ${scheduled} agendado${scheduled !== 1 ? "s" : ""}` : ""}`,
        route: "/admin/programacao",
      });
    } else if (scheduled > 0) {
      items.push({
        id: "agenda", status: "warn", label: "Jogos Hoje", value: 0,
        detail: `só agendada (${scheduled}) — nada no ar ainda`,
        route: "/admin/programacao",
      });
    } else {
      items.push({
        id: "agenda", status: "error", label: "Jogos Hoje", value: 0,
        detail: "agenda de hoje NÃO publicada",
        route: "/admin/programacao",
      });
    }
  }

  // Ao vivo agora (informativo: zero não é problema).
  items.push({
    id: "live",
    status: liveCount === null ? "unknown" : liveCount > 0 ? "ok" : "info",
    label: "Ao vivo agora",
    value: liveCount,
    detail: liveCount === null ? "a carregar…" : liveCount > 0 ? "a decorrer agora" : "nenhum neste momento",
    route: "/admin/programacao",
  });

  // Agendado vencido (reutiliza a semântica do painel do Lote A).
  if (!overdue) {
    items.push({
      id: "overdue", status: "unknown", label: "Agendado vencido", value: null,
      detail: "não foi possível verificar", route: "/admin/programacao",
    });
  } else if (overdue.overdue === 0) {
    items.push({
      id: "overdue", status: "ok", label: "Agendado vencido", value: 0,
      detail: "nada vencido à espera", route: "/admin/programacao",
    });
  } else if (overdue.beyondGrace > 0) {
    items.push({
      id: "overdue", status: "error", label: "Agendado vencido", value: overdue.overdue,
      detail: "ativação automática pode ter parado — ver painel abaixo",
      route: "/admin/programacao",
    });
  } else {
    items.push({
      id: "overdue", status: "warn", label: "Agendado vencido", value: overdue.overdue,
      detail: "aguardando o próximo ciclo de ativação",
      route: "/admin/programacao",
    });
  }

  // Canais de hoje sem logo.
  if (channelsWithoutLogo === null) {
    items.push({
      id: "channels-no-logo", status: "unknown", label: "Canais sem logo", value: null,
      detail: "não foi possível verificar", route: "/admin/canais-logos?filtro=sem-logo",
    });
  } else if (channelsWithoutLogo === 0) {
    items.push({
      id: "channels-no-logo", status: "ok", label: "Canais sem logo", value: 0,
      detail: "todos os canais de hoje têm logo", route: "/admin/canais-logos?filtro=sem-logo",
    });
  } else {
    items.push({
      id: "channels-no-logo", status: "warn", label: "Canais sem logo", value: channelsWithoutLogo,
      detail: "na agenda de hoje", route: "/admin/canais-logos?filtro=sem-logo",
    });
  }

  // "Tudo OK" só com agenda no ar e sem avisos/erros conhecidos; itens
  // desconhecidos (leitura falhou) não contam como OK.
  const tudoOk = items.every(
    (i) => i.id === "live" || i.status === "ok",
  );
  return { items, tudoOk };
}
