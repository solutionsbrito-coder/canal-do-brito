import { describe, it, expect } from "vitest";
import { buildHojeStrip, countOverdueScheduled, OVERDUE_GRACE_MS } from "../dashboardHoje";

const NOW = new Date("2026-12-29T15:00:00-03:00").getTime();
const iso = (ms: number) => new Date(ms).toISOString();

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
  const okInput = {
    todayGames: [{ active: true }, { active: true }],
    liveCount: 1,
    overdue: { overdue: 0, beyondGrace: 0 },
    channelsWithoutLogo: 0,
    now: NOW,
  };

  it("tudo OK quando agenda publicada, sem vencidos e sem canais sem logo", () => {
    const { items, tudoOk } = buildHojeStrip(okInput);
    expect(tudoOk).toBe(true);
    expect(items.map((i) => i.id)).toEqual(["agenda", "live", "overdue", "channels-no-logo"]);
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
      todayGames: undefined, liveCount: null, overdue: null, channelsWithoutLogo: null, now: NOW,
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
