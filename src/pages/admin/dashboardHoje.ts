/**
 * Faixa "Hoje" do dashboard (Lote C, item 10): responde "tudo OK hoje?"
 * em segundos, consolidando números que antes estavam espalhados pelo
 * checklist de saúde, pelo painel de ativações e pelo cartão "Jogos Hoje".
 * Lógica pura/testável; o componente só busca os dados e renderiza.
 */

export type HojeStatus = "ok" | "warn" | "error" | "info" | "unknown";

export interface HojeItem {
  id: "agenda" | "live" | "overdue" | "channels-no-logo" | "cron";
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

/** Linha da RPC cron_health() (E5, admin-only). */
export interface CronJobHealth {
  jobname: string;
  schedule: string;
  active: boolean;
  last_run: string | null;
  last_status: string | null;
  last_error: string | null;
  minutes_since_last_run: number | null;
}

/**
 * Limiar de atraso (minutos sem execução) por padrão de agendamento,
 * calibrado nos ciclos reais de produção (02/01/2027):
 * processar-fila-emails *\/5, verificar-pagamentos-pendentes *\/10,
 * retry-failed-emails *\/15, limpar-carrinhos-abandonados 0 *\/6,
 * analytics-agregar-diario 30 6 (diário), limpar-eventos-analytics
 * 0 7 * * 0 (semanal). Desconhecido = 26h, como um diário.
 */
export function cronOverdueThresholdMinutes(schedule: string): number {
  const parts = schedule.trim().split(/\s+/);
  if (parts.length !== 5) return 26 * 60;
  const [minute, hour, dom, month, dow] = parts;
  const everyMinute = /^\*\/(\d+)$/.exec(minute);
  if (everyMinute && hour === "*" && dom === "*" && month === "*" && dow === "*") {
    const n = Number(everyMinute[1]);
    if (n === 5) return 20;
    if (n === 10) return 35;
    if (n === 15) return 45;
    return n * 3 + 5;
  }
  const everyHour = /^\*\/(\d+)$/.exec(hour);
  if (/^\d+$/.test(minute) && everyHour && dom === "*" && month === "*" && dow === "*") {
    return Number(everyHour[1]) * 60 + 60; // 0 */6 → 7h
  }
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && dom === "*" && month === "*") {
    return dow === "*" ? 26 * 60 : 8 * 24 * 60; // diário 26h; semanal 8 dias
  }
  return 26 * 60;
}

function formatAge(minutes: number): string {
  if (minutes < 60) return `há ${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 48 * 60) return `há ${Math.round(minutes / 60)}h`;
  return `há ${Math.round(minutes / (24 * 60))} dias`;
}

/**
 * Item de saúde do cron da faixa. undefined = a carregar; null = RPC
 * falhou (não quebra a faixa, mas também não conta como OK). Job
 * inativo é ignorado; sem execução registrada é atenção honesta —
 * resolve-se sozinho na primeira execução (ex.: job recém-criado).
 */
export function buildCronItem(
  jobs: readonly CronJobHealth[] | null | undefined,
  now: number,
): HojeItem {
  const base = { id: "cron" as const, label: "Rotinas automáticas", route: "/admin/dashboard" };
  if (jobs === undefined) {
    return { ...base, status: "unknown", value: null, detail: "a carregar…" };
  }
  if (jobs === null) {
    return { ...base, status: "unknown", value: null, detail: "não foi possível verificar" };
  }
  const active = jobs.filter((j) => j.active);
  const problems: { severity: "error" | "warn"; text: string }[] = [];
  for (const job of active) {
    const lastRunMs = job.last_run ? new Date(job.last_run).getTime() : NaN;
    const minutes = !Number.isNaN(lastRunMs)
      ? (now - lastRunMs) / 60_000
      : job.minutes_since_last_run;
    if (job.last_status === "failed") {
      const when = minutes !== null && minutes !== undefined ? ` ${formatAge(minutes)}` : "";
      const err = job.last_error ? `: ${job.last_error}` : "";
      problems.push({ severity: "error", text: `${job.jobname} falhou${when}${err}` });
    } else if (minutes === null || minutes === undefined) {
      problems.push({ severity: "warn", text: `${job.jobname} sem execução registrada` });
    } else if (minutes > cronOverdueThresholdMinutes(job.schedule)) {
      problems.push({
        severity: "warn",
        text: `${job.jobname} atrasado — última execução ${formatAge(minutes)}`,
      });
    }
  }
  if (problems.length === 0) {
    return {
      ...base, status: "ok", value: active.length,
      detail: active.length === 1 ? "1 rotina em dia" : `${active.length} rotinas em dia`,
    };
  }
  const first = problems[0];
  const extra = problems.length > 1 ? ` · +${problems.length - 1} outra${problems.length > 2 ? "s" : ""}` : "";
  return {
    ...base,
    status: problems.some((p) => p.severity === "error") ? "error" : "warn",
    value: problems.length,
    detail: `${first.text}${extra}`,
  };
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
  /** Saúde do cron (RPC cron_health); undefined = a carregar, null = erro. */
  cron: readonly CronJobHealth[] | null | undefined;
  now: number;
}

export function buildHojeStrip(input: HojeInput): { items: HojeItem[]; tudoOk: boolean } {
  const { todayGames, liveCount, overdue, channelsWithoutLogo, cron, now } = input;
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

  // Saúde do cron (E5): causa, complementando o sintoma "vencido" acima.
  items.push(buildCronItem(cron, now));

  // "Tudo OK" só com agenda no ar e sem avisos/erros conhecidos; itens
  // desconhecidos (leitura falhou) não contam como OK.
  const tudoOk = items.every(
    (i) => i.id === "live" || i.status === "ok",
  );
  return { items, tudoOk };
}
