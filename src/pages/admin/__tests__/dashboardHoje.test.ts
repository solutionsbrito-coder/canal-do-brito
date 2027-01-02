import { describe, it, expect } from "vitest";
import {
  buildHojeStrip, buildCronItem, countOverdueScheduled,
  cronOverdueThresholdMinutes, OVERDUE_GRACE_MS, type CronJobHealth,
} from "../dashboardHoje";

const NOW = new Date("2026-12-29T15:00:00-03:00").getTime();
const iso = (ms: number) => new Date(ms).toISOString();

/** Job fictício cuja última execução foi há `minutesAgo` minutos. */
function job(
  jobname: string,
  schedule: string,
  minutesAgo: number | null,
  extra: Partial<CronJobHealth> = {},
): CronJobHealth {
  return {
    jobname, schedule, active: true,
    last_run: minutesAgo === null ? null : iso(NOW - minutesAgo * 60_000),
    last_status: minutesAgo === null ? null : "succeeded",
    last_error: null,
    minutes_since_last_run: minutesAgo,
    ...extra,
  };
}

describe("countOverdueScheduled", () => {
  it("conta só vencidos e separa os além da margem", () => {
    const r = countOverdueScheduled(
      [
        iso(NOW - 5 * 60_000), // vencido dentro da margem
        iso(NOW - OVERDUE_GRACE_MS - 60_000), // além da margem
        iso(NOW + 60_000), // futuro
        null,
        undefined,
        "data-invalida",
      ],
      NOW,
    );
    expect(r).toEqual({ overdue: 2, beyondGrace: 1 });
  });

  it("lista vazia = zero", () => {
    expect(countOverdueScheduled([], NOW)).toEqual({ overdue: 0, beyondGrace: 0 });
  });
});

describe("buildHojeStrip", () => {
  const okCron: CronJobHealth[] = [
    job("processar-fila-emails", "*/5 * * * *", 2),
    job("analytics-agregar-diario", "30 6 * * *", 600),
  ];
  const okInput = {
    todayGames: [{ active: true }, { active: true }],
    liveCount: 1,
    overdue: { overdue: 0, beyondGrace: 0 },
    channelsWithoutLogo: 0,
    cron: okCron,
    now: NOW,
  };

  it("tudo OK quando agenda publicada, sem vencidos e sem canais sem logo", () => {
    const { items, tudoOk } = buildHojeStrip(okInput);
    expect(tudoOk).toBe(true);
    expect(items.map((i) => i.id)).toEqual(["agenda", "live", "overdue", "channels-no-logo", "cron"]);
    expect(items[0]).toMatchObject({ status: "ok", value: 2 });
    expect(items[1]).toMatchObject({ status: "ok", value: 1 });
  });

  it("agenda vazia é erro e derruba o tudoOk", () => {
    const { items, tudoOk } = buildHojeStrip({ ...okInput, todayGames: [], liveCount: 0 });
    expect(items[0].status).toBe("error");
    expect(items[0].detail).toMatch(/NÃO publicada/);
    expect(tudoOk).toBe(false);
    // Ao vivo zero é só informativo, não erro.
    expect(items[1].status).toBe("info");
  });

  it("agenda só agendada é aviso, não erro", () => {
    const { items } = buildHojeStrip({
      ...okInput,
      todayGames: [{ active: false, publish_at: iso(NOW + 3_600_000) }],
    });
    expect(items[0].status).toBe("warn");
    expect(items[0].value).toBe(0);
  });

  it("vencido além da margem é erro; dentro da margem é aviso", () => {
    const beyond = buildHojeStrip({ ...okInput, overdue: { overdue: 3, beyondGrace: 1 } });
    expect(beyond.items[2]).toMatchObject({ status: "error", value: 3 });
    expect(beyond.tudoOk).toBe(false);
    const within = buildHojeStrip({ ...okInput, overdue: { overdue: 1, beyondGrace: 0 } });
    expect(within.items[2].status).toBe("warn");
  });

  it("canais sem logo geram aviso com rota para o filtro", () => {
    const { items, tudoOk } = buildHojeStrip({ ...okInput, channelsWithoutLogo: 4 });
    expect(items[3]).toMatchObject({ status: "warn", value: 4 });
    expect(items[3].route).toContain("filtro=sem-logo");
    expect(tudoOk).toBe(false);
  });

  it("leituras indisponíveis são 'unknown' e não contam como OK", () => {
    const { items, tudoOk } = buildHojeStrip({
      todayGames: undefined, liveCount: null, overdue: null, channelsWithoutLogo: null, cron: null, now: NOW,
    });
    expect(items.every((i) => i.status === "unknown")).toBe(true);
    expect(tudoOk).toBe(false);
  });

  it("jogos arquivados não contam como publicados", () => {
    const { items } = buildHojeStrip({
      ...okInput,
      todayGames: [{ active: true, archived: true }],
    });
    expect(items[0].status).toBe("error");
  });
});

describe("cronOverdueThresholdMinutes (ciclos reais de produção)", () => {
  it("limiares por ciclo", () => {
    expect(cronOverdueThresholdMinutes("*/5 * * * *")).toBe(20);
    expect(cronOverdueThresholdMinutes("*/10 * * * *")).toBe(35);
    expect(cronOverdueThresholdMinutes("*/15 * * * *")).toBe(45);
    expect(cronOverdueThresholdMinutes("0 */6 * * *")).toBe(7 * 60);
    expect(cronOverdueThresholdMinutes("30 6 * * *")).toBe(26 * 60);
    expect(cronOverdueThresholdMinutes("0 7 * * 0")).toBe(8 * 24 * 60);
    expect(cronOverdueThresholdMinutes("expressao-estranha")).toBe(26 * 60);
  });
});

describe("buildCronItem (E5)", () => {
  it("tudo em dia = ok discreto com contagem de rotinas", () => {
    const item = buildCronItem(
      [
        job("processar-fila-emails", "*/5 * * * *", 3),
        job("verificar-pagamentos-pendentes", "*/10 * * * *", 8),
        job("retry-failed-emails", "*/15 * * * *", 12),
        job("limpar-carrinhos-abandonados", "0 */6 * * *", 300),
        job("analytics-agregar-diario", "30 6 * * *", 1_200),
        job("limpar-eventos-analytics", "0 7 * * 0", 6 * 24 * 60),
      ],
      NOW,
    );
    expect(item).toMatchObject({ id: "cron", status: "ok", value: 6 });
    expect(item.detail).toMatch(/6 rotinas em dia/);
  });

  it("atraso além do limiar do ciclo é atenção nomeando o job e há quanto tempo", () => {
    const item = buildCronItem([job("processar-fila-emails", "*/5 * * * *", 130)], NOW);
    expect(item.status).toBe("warn");
    expect(item.value).toBe(1);
    expect(item.detail).toMatch(/processar-fila-emails atrasado/);
    expect(item.detail).toMatch(/há 2h/);
  });

  it("dentro do limiar não alarma (diário há 20h, semanal há 7 dias)", () => {
    const item = buildCronItem(
      [
        job("analytics-agregar-diario", "30 6 * * *", 20 * 60),
        job("limpar-eventos-analytics", "0 7 * * 0", 7 * 24 * 60),
      ],
      NOW,
    );
    expect(item.status).toBe("ok");
  });

  it("última execução failed é erro com resumo", () => {
    const item = buildCronItem(
      [job("retry-failed-emails", "*/15 * * * *", 10, {
        last_status: "failed", last_error: "connection timeout",
      })],
      NOW,
    );
    expect(item.status).toBe("error");
    expect(item.detail).toMatch(/retry-failed-emails falhou há 10 min: connection timeout/);
  });

  it("sem execução registrada é atenção (job recém-criado resolve na 1ª execução)", () => {
    const item = buildCronItem([job("analytics-agregar-diario", "30 6 * * *", null)], NOW);
    expect(item.status).toBe("warn");
    expect(item.detail).toMatch(/sem execução registrada/);
  });

  it("job inativo é ignorado", () => {
    const item = buildCronItem(
      [job("job-desligado", "*/5 * * * *", 99_999, { active: false })],
      NOW,
    );
    expect(item).toMatchObject({ status: "ok", value: 0 });
  });

  it("RPC com erro = unknown sem quebrar; a carregar = unknown", () => {
    expect(buildCronItem(null, NOW)).toMatchObject({
      status: "unknown", value: null, detail: "não foi possível verificar",
    });
    expect(buildCronItem(undefined, NOW).status).toBe("unknown");
  });

  it("vários problemas: conta todos e nomeia o primeiro", () => {
    const item = buildCronItem(
      [
        job("processar-fila-emails", "*/5 * * * *", 60),
        job("verificar-pagamentos-pendentes", "*/10 * * * *", 90),
      ],
      NOW,
    );
    expect(item.value).toBe(2);
    expect(item.detail).toMatch(/processar-fila-emails/);
    expect(item.detail).toMatch(/\+1 outra/);
  });
});
