import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { findMatchesInOtherDays, gameMatchesSearch, normalizeSearchText } from "../agendaSearch";
import { buildProgramacaoRedirect } from "../agendaRedirect";
import { metaForTab, OG_IMAGE_URL, ROUTE_META } from "../routeMeta";
import { ErrorRetry } from "@/components/public/ErrorRetry";
import type { DailyGame } from "@/hooks/useDailyGames";

const g = (over: Partial<DailyGame> = {}): DailyGame => ({
  id: Math.random().toString(),
  date: "2026-12-29",
  home_team: "Flamengo",
  away_team: "Palmeiras",
  competition: "Brasileirão",
  competition_detail: null,
  game_time: "20:00",
  channels: ["Globo"],
  is_live: false,
  is_womens: false,
  active: true,
  archived: false,
  status_short: "NS",
  elapsed_minutes: null,
  publish_at: null,
  sport_type: "football",
  created_at: "",
  ...over,
});

describe("busca entre dias (Lote B)", () => {
  it("jogo de amanhã aparece buscando hoje, com o dia nomeado", () => {
    const hoje = g({ id: "h1", home_team: "Santos", away_team: "Grêmio" });
    const amanha = g({ id: "a1", date: "2026-12-30" });
    const result = findMatchesInOtherDays(
      [
        { date: "2026-12-29", games: [hoje] },
        { date: "2026-12-30", games: [amanha] },
      ],
      "2026-12-29",
      "flamengo",
      new Map(),
    );
    expect(result).toEqual([{ date: "2026-12-30", games: [amanha] }]);
  });

  it("apelido continua funcionando entre dias (Mengão, Verdão)", () => {
    expect(gameMatchesSearch(g(), "Mengão")).toBe(true);
    expect(gameMatchesSearch(g(), "verdao")).toBe(true);
    expect(gameMatchesSearch(g(), "timão")).toBe(false);
  });

  it("busca vazia não procura em outros dias", () => {
    expect(
      findMatchesInOtherDays([{ date: "2026-12-30", games: [g()] }], "2026-12-29", "  ", new Map()),
    ).toEqual([]);
  });

  it("canal casa por alias/chave compacta", () => {
    const info = { keys: new Set(["premiere"]), text: "premiere pfc" };
    expect(gameMatchesSearch(g(), "PFC", info, "premiere")).toBe(true);
  });
});

describe("redirect da agenda duplicada (Lote B)", () => {
  it("/agenda-esportiva e /agenda caem na Programação preservando date/UTM", () => {
    expect(buildProgramacaoRedirect("?date=2026-12-30&utm_source=whatsapp")).toBe(
      "/programacao?date=2026-12-30&utm_source=whatsapp",
    );
    expect(buildProgramacaoRedirect("")).toBe("/programacao");
    expect(buildProgramacaoRedirect("?date=lixo&foo=bar")).toBe("/programacao");
  });
});

describe("preview por rota (Lote B)", () => {
  it("cada rota pública tem título/descrição próprios", () => {
    const titles = Object.values(ROUTE_META).map((m) => m.title);
    expect(new Set(titles).size).toBe(titles.length);
    expect(metaForTab("filmes-e-series").path).toBe("/filmes-e-series");
    expect(metaForTab("desconhecida").path).toBe("/programacao");
  });

  it("og:image é do próprio domínio, não bucket de terceiro", () => {
    expect(OG_IMAGE_URL.startsWith("https://canaldobrito.site/")).toBe(true);
  });
});

describe("busca em Filmes (normalização)", () => {
  it("acha título sem acento", () => {
    const titles = ["Cidade de Deus", "O Auto da Compadecida", "Tropa de Elite"];
    const q = normalizeSearchText("compadecida");
    expect(titles.filter((t) => normalizeSearchText(t).includes(q))).toEqual([
      "O Auto da Compadecida",
    ]);
    expect(normalizeSearchText("Ação")).toBe("acao");
  });
});

describe("erro com retry (Lote B)", () => {
  it("mostra mensagem honesta e chama o retry", () => {
    const onRetry = vi.fn();
    render(
      <ErrorRetry
        title="Não foi possível carregar os títulos"
        message="A conexão caiu."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
