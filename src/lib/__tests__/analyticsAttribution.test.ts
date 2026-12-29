import { describe, it, expect, beforeEach } from "vitest";
import {
  ATTRIBUTION_KEY,
  LEGACY_ATTRIBUTION_KEY,
  storeAttribution,
  getStoredAttribution,
  computeEngagementByGroup,
  abVerdict,
  AB_MIN_SHARES_PER_VARIANT,
  attributeShareAccesses,
} from "../analytics";

describe("atribuição unificada (link curto × analytics)", () => {
  beforeEach(() => sessionStorage.clear());

  it("storeAttribution grava na chave única que getStoredAttribution lê", () => {
    storeAttribution({
      utm_source: "whatsapp",
      utm_medium: "status",
      utm_campaign: "share-programacao",
      tab: "schedule",
      via: "short-link",
    });
    expect(sessionStorage.getItem(ATTRIBUTION_KEY)).not.toBeNull();
    expect(sessionStorage.getItem(LEGACY_ATTRIBUTION_KEY)).toBeNull();
    const got = getStoredAttribution();
    expect(got?.utm_campaign).toBe("share-programacao");
    expect(got?.tab).toBe("schedule");
  });

  it("migra a chave legada cdb:attribution para a unificada e limpa a antiga", () => {
    sessionStorage.setItem(
      LEGACY_ATTRIBUTION_KEY,
      JSON.stringify({ utm_source: "whatsapp", utm_campaign: "share-filmes-e-series", tab: "novidades" }),
    );
    const got = getStoredAttribution();
    expect(got?.utm_campaign).toBe("share-filmes-e-series");
    // Regravado na chave única; legada removida.
    expect(sessionStorage.getItem(ATTRIBUTION_KEY)).toContain("share-filmes-e-series");
    expect(sessionStorage.getItem(LEGACY_ATTRIBUTION_KEY)).toBeNull();
    // Segunda leitura já vem da chave única.
    expect(getStoredAttribution()?.utm_campaign).toBe("share-filmes-e-series");
  });

  it("chave unificada tem prioridade sobre a legada", () => {
    sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify({ utm_campaign: "share-programacao" }));
    sessionStorage.setItem(LEGACY_ATTRIBUTION_KEY, JSON.stringify({ utm_campaign: "share-antiga" }));
    expect(getStoredAttribution()?.utm_campaign).toBe("share-programacao");
  });

  it("sem atribuição devolve null", () => {
    expect(getStoredAttribution()).toBeNull();
  });
});

describe("engajamento honesto (substitui a conversão tautológica)", () => {
  const ev = (
    event: string,
    session: string,
    created_at: string,
    campaign = "share-programacao",
  ): { event: string; session_id: string; user_id: string; created_at: string; utm_campaign: string } => ({
    event,
    session_id: session,
    user_id: `u-${session}`,
    created_at,
    utm_campaign: campaign,
  });
  const byCampaign = (e: ReturnType<typeof ev>) => e.utm_campaign;

  it("tab_view automático NÃO conta como engajamento", () => {
    const stats = computeEngagementByGroup(
      [
        ev("landing_with_utm", "s1", "2026-12-29T10:00:00Z"),
        ev("tab_view", "s1", "2026-12-29T10:00:01Z"),
        ev("tab_view", "s1", "2026-12-29T10:00:02Z"),
      ],
      byCampaign,
    );
    expect(stats.get("share-programacao")).toEqual({
      landingSessions: 1,
      engagedSessions: 0,
      rate: 0,
    });
  });

  it("ação deliberada na mesma sessão conta; sessão sem ação não", () => {
    const stats = computeEngagementByGroup(
      [
        ev("landing_with_utm", "s1", "2026-12-29T10:00:00Z"),
        ev("landing_with_utm", "s2", "2026-12-29T10:05:00Z"),
        ev("agenda_filter_channel", "s1", "2026-12-29T10:01:00Z"),
        ev("content_card_click", "s3-sem-landing", "2026-12-29T10:02:00Z"),
      ],
      byCampaign,
    );
    expect(stats.get("share-programacao")).toEqual({
      landingSessions: 2,
      engagedSessions: 1,
      rate: 0.5,
    });
  });

  it("ação anterior à chegada não conta para aquela sessão", () => {
    const stats = computeEngagementByGroup(
      [
        ev("agenda_search", "s1", "2026-12-29T09:00:00Z"),
        ev("landing_with_utm", "s1", "2026-12-29T10:00:00Z"),
      ],
      byCampaign,
    );
    expect(stats.get("share-programacao")?.engagedSessions).toBe(0);
  });

  it("landings repetidas da mesma sessão contam uma vez no denominador", () => {
    const stats = computeEngagementByGroup(
      [
        ev("landing_with_utm", "s1", "2026-12-29T10:00:00Z"),
        ev("landing_with_utm", "s1", "2026-12-29T10:10:00Z"),
        ev("content_card_click", "s1", "2026-12-29T10:11:00Z"),
      ],
      byCampaign,
    );
    expect(stats.get("share-programacao")).toEqual({
      landingSessions: 1,
      engagedSessions: 1,
      rate: 1,
    });
  });
});

describe("veredito A/B com amostra mínima", () => {
  it("4 envios não declaram vencedor (caso da auditoria)", () => {
    expect(abVerdict({ shares: 2, landings: 2 }, { shares: 2, landings: 0 })).toEqual({
      status: "insufficient",
      minPerVariant: AB_MIN_SHARES_PER_VARIANT,
    });
  });

  it("amostra grande de um lado só continua insuficiente", () => {
    expect(abVerdict({ shares: 100, landings: 90 }, { shares: 3, landings: 0 }).status).toBe(
      "insufficient",
    );
  });

  it("vencedor é pela taxa de clique, não por acessos brutos", () => {
    // B tem mais acessos brutos, mas A converte melhor por envio.
    const v = abVerdict(
      { shares: AB_MIN_SHARES_PER_VARIANT, landings: 10 },
      { shares: AB_MIN_SHARES_PER_VARIANT * 4, landings: 24 },
    );
    expect(v).toEqual({ status: "winner", winner: "A" });
  });

  it("taxas iguais com amostra suficiente = empate", () => {
    expect(
      abVerdict(
        { shares: AB_MIN_SHARES_PER_VARIANT, landings: 5 },
        { shares: AB_MIN_SHARES_PER_VARIANT * 2, landings: 10 },
      ),
    ).toEqual({ status: "tie" });
  });
});

describe("acessos do histórico contados uma vez por link", () => {
  it("mesmo utm_content em vários envios: total só no mais recente", () => {
    const rows = [
      { id: "novo", utm_content: "fmt-completa", created_at: "2026-12-29T12:00:00Z" },
      { id: "meio", utm_content: "fmt-completa", created_at: "2026-12-29T10:00:00Z" },
      { id: "velho", utm_content: "fmt-completa", created_at: "2026-12-28T10:00:00Z" },
      { id: "outro", utm_content: "fmt-curta", created_at: "2026-12-29T11:00:00Z" },
      { id: "sem-conteudo", utm_content: null, created_at: "2026-12-29T09:00:00Z" },
    ];
    const out = attributeShareAccesses(rows, { "fmt-completa": 7, "fmt-curta": 3 });
    expect(out.get("novo")).toBe(7);
    expect(out.get("meio")).toBeNull();
    expect(out.get("velho")).toBeNull();
    expect(out.get("outro")).toBe(3);
    expect(out.get("sem-conteudo")).toBeNull();
    // Soma exibida = total real, sem repetição.
    const shown = [...out.values()].reduce<number>((acc, v) => acc + (v ?? 0), 0);
    expect(shown).toBe(10);
  });
});
