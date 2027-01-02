import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProgramacaoTab from "../ProgramacaoTab";

// Harness enxuto: hooks de dados e componentes filhos viram mocks que
// capturam as props; o que está sob teste é o estado de filtros da
// ProgramacaoTab (persistência entre dias, busca única, collapseEnded).
const captured = vi.hoisted(() => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const offset = (days: number) => {
    const [y, m, d] = today.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  };
  const game = (id: string, date: string, home: string, away: string) => ({
    id,
    date,
    home_team: home,
    away_team: away,
    competition: "Brasileirão",
    competition_detail: null,
    game_time: "20:00",
    channels: ["ESPN"],
    is_live: false,
    is_womens: false,
    active: true,
    archived: false,
    status_short: "",
    elapsed_minutes: null,
    publish_at: null,
    sport_type: "football",
    created_at: `${date}T00:00:00.000Z`,
  });
  return {
    games: [
      game("hoje-1", today, "Palmeiras", "Santos"),
      game("amanha-1", offset(1), "Palmeiras", "Corinthians"),
    ],
    toolbarProps: null as null | Record<string, unknown>,
    sportBarProps: null as null | Record<string, unknown>,
    timeSectionProps: null as null | Record<string, unknown>,
  };
});

vi.mock("@/hooks/useDailyGames", () => ({
  useAllDailyGamesRange: () => ({
    data: captured.games,
    isLoading: false,
    isError: false,
    isFetching: false,
    dataUpdatedAt: Date.now(),
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/useRealtimeDailyGames", () => ({
  useRealtimeDailyGames: () => undefined,
}));
vi.mock("@/hooks/useBanners", () => ({
  // Sem banner de campanha: home fica como estava (PremiumCTA visível).
  useBannersByCategory: () => ({ data: undefined }),
}));
vi.mock("@/hooks/useMeuCanal", () => ({
  useMeuCanal: () => ({
    prefs: { teams: [], sports: [], competitions: [] },
  }),
}));
vi.mock("@/components/public/cinema/PremiumCTA", () => ({
  PremiumCTA: () => null,
}));
vi.mock("@/components/agenda/public/LiveHeroCard", () => ({
  LiveHeroCard: () => null,
}));
vi.mock("@/components/agenda/public/HighlightsCarousel", () => ({
  HighlightsCarousel: () => null,
}));
vi.mock("@/components/agenda/public/SportSection", () => ({
  SportSection: () => null,
}));
vi.mock("@/components/agenda/public/AgoraButton", () => ({
  AgoraButton: () => null,
}));
vi.mock("@/components/agenda/public/EmptyDayState", () => ({
  EmptyDayState: () => null,
}));
vi.mock("@/components/agenda/public/AgendaSkeleton", () => ({
  AgendaSkeleton: () => null,
}));
vi.mock("@/components/agenda/public/SportFilterBar", () => ({
  SportFilterBar: (props: Record<string, unknown>) => {
    captured.sportBarProps = props;
    return null;
  },
}));
vi.mock("@/components/agenda/public/ScheduleToolbar", () => ({
  ScheduleToolbar: (props: Record<string, unknown>) => {
    captured.toolbarProps = props;
    return (
      <input
        type="search"
        aria-label="Buscar na barra fixa"
        value={String(props.search ?? "")}
        onChange={(e) => (props.onSearch as (v: string) => void)(e.target.value)}
      />
    );
  },
}));
vi.mock("@/components/agenda/public/TimeSection", () => ({
  TimeSection: (props: Record<string, unknown>) => {
    captured.timeSectionProps = props;
    return null;
  },
}));

function renderTab(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ProgramacaoTab />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  captured.toolbarProps = null;
  captured.sportBarProps = null;
  captured.timeSectionProps = null;
});

describe("ProgramacaoTab — filtros persistem entre dias", () => {
  it("trocar para Amanhã mantém busca, status, canal, esporte e só-meus", () => {
    renderTab("/?q=Palmeiras&status=soon&canal=espn&esporte=football&meus=1");

    // Busca única: só o campo da barra fixa (sem duplicado no topo).
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
    expect(captured.toolbarProps).toMatchObject({
      search: "Palmeiras",
      status: "soon",
      channel: "espn",
    });
    expect(captured.sportBarProps).toMatchObject({ active: "football" });
    expect(
      screen
        .getByRole("button", { name: "Mostrar só os jogos do que você segue" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    // "Em outros dias" aparece abaixo da barra fixa (depois dela no DOM).
    const crossDay = screen.getByRole("region", { name: "Resultados em outros dias" });
    const searchbox = screen.getByRole("searchbox");
    expect(
      searchbox.compareDocumentPosition(crossDay) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(crossDay.textContent).toContain("Amanhã");

    fireEvent.click(screen.getByRole("button", { name: /Amanhã, 1 jogo/ }));

    expect(screen.getByRole("heading", { name: "AGENDA DE AMANHÃ" })).toBeTruthy();
    expect(captured.toolbarProps).toMatchObject({
      search: "Palmeiras",
      status: "soon",
      channel: "espn",
    });
    expect(captured.sportBarProps).toMatchObject({ active: "football" });
    expect(
      screen
        .getByRole("button", { name: "Mostrar só os jogos do que você segue" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getAllByRole("searchbox")).toHaveLength(1);
  });

  it("collapseEnded: ligado hoje sem busca; desligado com filtro Encerrados ou busca", () => {
    const { unmount } = renderTab("/");
    expect(captured.timeSectionProps).toMatchObject({ collapseEnded: true });
    unmount();

    const second = renderTab("/?status=ended");
    expect(captured.timeSectionProps).toMatchObject({ collapseEnded: false });
    second.unmount();

    renderTab("/?q=Palmeiras");
    expect(captured.timeSectionProps).toMatchObject({ collapseEnded: false });
  });
});
