import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GameCard } from "../GameCard";
import type { DailyGame } from "@/hooks/useDailyGames";

vi.mock("@/lib/gameUtils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/gameUtils")>("@/lib/gameUtils");
  return {
    ...actual,
    isGameCurrentlyLive: vi.fn(() => false),
    getMinutesUntilStart: vi.fn(() => 240),
    formatCountdown: vi.fn((m: number) => `${m}min`),
  };
});

const makeGame = (overrides: Partial<DailyGame> = {}): DailyGame => ({
  id: "g1",
  date: "2026-05-06",
  home_team: "Flamengo",
  away_team: "Palmeiras",
  competition: "Brasileirão",
  competition_detail: null,
  game_time: "21:00",
  channels: ["Globo"],
  is_live: false,
  is_womens: false,
  active: true,
  archived: false,
  status_short: "",
  elapsed_minutes: null,
  publish_at: null,
  sport_type: "football",
  created_at: "2026-05-06T00:00:00",
  ...overrides,
});

describe("GameCard", () => {
  beforeEach(async () => {
    localStorage.clear();
    // O teste "ao vivo" abaixo altera os mocks; sem reset, o teste do
    // sino (Lote 1) herdaria live=true e esconderia sino/ICS.
    const { isGameCurrentlyLive, getMinutesUntilStart } = await import("@/lib/gameUtils");
    (isGameCurrentlyLive as ReturnType<typeof vi.fn>).mockReturnValue(false);
    (getMinutesUntilStart as ReturnType<typeof vi.fn>).mockReturnValue(240);
  });

  it("renders football game with both teams and competition", () => {
    render(<GameCard game={makeGame()} index={0} />);
    expect(screen.getByText("Flamengo")).toBeInTheDocument();
    expect(screen.getByText("Palmeiras")).toBeInTheDocument();
    // Exato (não regex): o chip "Seguir Brasileirão" do Lote 1 também
    // contém o nome, e não deve contar como o título da competição.
    expect(screen.getByText("Brasileirão")).toBeInTheDocument();
    expect(screen.getByText("21:00")).toBeInTheDocument();
    expect(screen.getByText("Futebol")).toBeInTheDocument();
  });

  it("renders sport label for basketball", () => {
    render(<GameCard game={makeGame({ sport_type: "basketball", competition: "NBA" })} index={0} />);
    // Exato: o chip "Seguir Basquete" do Lote 1 também contém o nome.
    expect(screen.getByText("Basquete")).toBeInTheDocument();
  });

  it("uses event layout (no vs) for non-adversarial sports like F1", () => {
    render(
      <GameCard
        game={makeGame({ sport_type: "f1", home_team: "GP de Mônaco", away_team: "" })}
        index={0}
      />
    );
    expect(screen.getByText("GP de Mônaco")).toBeInTheDocument();
    expect(screen.queryByText(/^vs$/i)).toBeNull();
  });

  it("shows AO VIVO badge when live", async () => {
    const { isGameCurrentlyLive } = await import("@/lib/gameUtils");
    (isGameCurrentlyLive as ReturnType<typeof vi.fn>).mockReturnValue(true);
    render(<GameCard game={makeGame()} index={0} />);
    expect(screen.getByText(/ao vivo/i)).toBeInTheDocument();
  });

  it("renders reminder bell and ICS button for upcoming games (Lote 1)", () => {
    render(<GameCard game={makeGame()} index={0} />);
    expect(screen.getByLabelText(/me avise 15 min antes/i)).toBeInTheDocument();
    // Agenda mora no menu ⋯ Radix (card enxuto): abre por teclado
    // (pointerdown sintético do jsdom não abre) e confere.
    const trigger = screen.getByLabelText(/mais ações/i);
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByLabelText(/adicionar .* à agenda/i)).toBeInTheDocument();
  });

  it("shows 'Sem transmissão confirmada' when no channels", () => {
    render(<GameCard game={makeGame({ channels: [] })} index={0} />);
    expect(screen.getByText(/sem transmissão confirmada/i)).toBeInTheDocument();
  });

  it("shows '+N' when more than 2 channels", () => {
    render(<GameCard game={makeGame({ channels: ["A", "B", "C", "D", "E"] })} index={0} />);
    expect(screen.getByText("+3")).toBeInTheDocument();
  });

  it("renders 'Onde assistir' label when there are channels", () => {
    render(<GameCard game={makeGame()} index={0} />);
    expect(screen.getByText(/onde assistir/i)).toBeInTheDocument();
  });
});
