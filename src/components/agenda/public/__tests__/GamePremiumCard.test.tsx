import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { render, screen } from "@testing-library/react";
import { GamePremiumCard } from "../GamePremiumCard";
import type { DailyGame } from "@/hooks/useDailyGames";

vi.mock("framer-motion", () => {
  const make = (tag: string) =>
    ({ children, ...props }: any) => {
      const { initial, animate, exit, transition, whileHover, whileTap, variants, layout, ...rest } = props;
      return createElement(tag, rest, children);
    };
  return {
    motion: new Proxy({}, { get: (_t, tag: string) => make(tag) }),
    AnimatePresence: ({ children }: any) => <>{children}</>,
  };
});

vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({ data: new Map() }),
  CHANNEL_MAPPINGS_QK: ["channel_logo_mappings"] as const,
}));

const game: DailyGame = {
  id: "1",
  date: "2099-01-01",
  home_team: "Borussia Mönchengladbach",
  away_team: "Atlético de Madrid",
  competition: "Campeonato Brasileiro Série A",
  competition_detail: "38ª rodada",
  game_time: "20:00",
  channels: ["ESPN", "SporTV", "Premiere", "BandSports"],
  is_live: false,
  is_womens: false,
  active: true,
  archived: false,
  status_short: "",
  elapsed_minutes: null,
  publish_at: null,
  sport_type: "football",
  created_at: "2099-01-01T00:00:00.000Z",
};

describe("GamePremiumCard (mobile)", () => {
  it("nomes dos times quebram em até 2 linhas em vez de cortar", () => {
    render(<GamePremiumCard game={game} index={0} />);
    const home = screen.getByText("Borussia Mönchengladbach");
    expect(home.className).toContain("line-clamp-2");
    expect(home.className).not.toContain("truncate");
    const away = screen.getByText(/Atlético de Madrid/);
    expect(away.className).toContain("line-clamp-2");
  });

  it("competição quebra em até 2 linhas (rodada não some)", () => {
    render(<GamePremiumCard game={game} index={0} />);
    const comp = screen.getByText(/Campeonato Brasileiro Série A/);
    expect(comp.className).toContain("line-clamp-2");
    expect(comp).toHaveTextContent("38ª rodada");
  });

  it("mostra até 3 canais e o +N tem alvo de toque de 36px", () => {
    render(<GamePremiumCard game={game} index={0} />);
    expect(screen.getByText("ESPN")).toBeInTheDocument();
    expect(screen.getByText("SporTV")).toBeInTheDocument();
    expect(screen.getByText("Premiere")).toBeInTheDocument();
    const more = screen.getByRole("button", { name: /Mostrar mais 1 canais/ });
    expect(more).toHaveTextContent("+1");
    expect(more.className).toContain("min-h-[36px]");
  });
});

describe("GamePremiumCard (dia esportivo e esporte desconhecido)", () => {
  it("jogo das 00:00 ganha selo fim do dia", () => {
    render(<GamePremiumCard game={{ ...game, game_time: "00:00" }} index={0} />);
    expect(screen.getByText("fim do dia")).toBeInTheDocument();
  });

  it("esporte fora do catálogo mostra nome cru, não Futebol", () => {
    render(
      <GamePremiumCard
        game={{ ...game, sport_type: "padel", competition: "Circuito de Padel" }}
        index={0}
        showSport
      />,
    );
    expect(screen.getAllByText(/Padel/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Futebol/)).toBeNull();
  });
});
