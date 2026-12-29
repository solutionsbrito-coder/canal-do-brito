import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DailyGamesManager } from "../DailyGamesManager";

// Render completo do manager (Radix etc.) é pesado sob carga paralela.
vi.setConfig({ testTimeout: 20_000 });

const mocks = vi.hoisted(() => ({
  games: [] as any[],
  mutateAsync: vi.fn(),
  mutate: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("sonner", () => ({
  toast: {
    success: mocks.toastSuccess,
    warning: mocks.toastWarning,
    error: mocks.toastError,
    info: mocks.toastInfo,
  },
}));
vi.mock("@/hooks/useDailyGames", () => ({
  useAllDailyGames: () => ({ data: mocks.games, isLoading: false }),
  useUpdateDailyGame: () => ({ mutate: mocks.mutate, mutateAsync: mocks.mutateAsync }),
  useDeleteDailyGame: () => ({ mutate: vi.fn() }),
  useInsertDailyGames: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteDailyGamesByDate: () => ({ mutateAsync: vi.fn() }),
  normalizeChannelsList: (input: unknown) =>
    String(input ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean),
}));
vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({
    data: new Map([
      ["sportv", { id: "1", name: "SporTV", name_normalized: "sportv", active: true }],
      ["premierefc", { id: "2", name: "Premiere", name_normalized: "premiere", active: true }],
      ["premiere", { id: "2", name: "Premiere", name_normalized: "premiere", active: true }],
    ]),
  }),
}));

const game = (over: Record<string, unknown>) => ({
  id: "g",
  date: "2026-12-30",
  home_team: "Flamengo",
  away_team: "Palmeiras",
  competition: "Brasileirão",
  competition_detail: "",
  game_time: "20:00",
  channels: ["Globo"],
  sport_type: "football",
  active: true,
  archived: false,
  is_live: false,
  is_womens: false,
  publish_at: null,
  ...over,
});

const renderManager = (date = "2026-12-30") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DailyGamesManager selectedDate={date} onSelectedDateChange={() => {}} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mutateAsync.mockResolvedValue(undefined);
  mocks.games = [];
});

describe("ordenação efetiva + 🌙", () => {
  it("00:00 vai por último (fim do dia) e 00:10 fica no começo", () => {
    mocks.games = [
      game({ id: "meia-noite", home_team: "MeiaNoite FC", game_time: "00:00" }),
      game({ id: "noite", home_team: "Noite FC", game_time: "23:00" }),
      game({ id: "madrugada", home_team: "Madrugada FC", game_time: "00:10" }),
      game({ id: "tarde", home_team: "Tarde FC", game_time: "16:00" }),
    ];
    const { container } = renderManager();
    const text = container.textContent ?? "";
    const order = ["Madrugada FC", "Tarde FC", "Noite FC", "MeiaNoite FC"].map((n) =>
      text.indexOf(n),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(screen.getAllByText(/🌙 fim do dia/)).toHaveLength(1);
  });
});

describe("seleção não vaza entre dias", () => {
  it("trocar a data limpa a seleção", () => {
    mocks.games = [game({ id: "a" }), game({ id: "b", home_team: "Vasco", game_time: "21:00" })];
    const { rerender } = renderManager("2026-12-30");
    fireEvent.click(screen.getByLabelText("Selecionar Flamengo x Palmeiras"));
    expect(screen.getByText("1 selecionado(s)")).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <DailyGamesManager selectedDate="2026-12-31" onSelectedDateChange={() => {}} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText(/selecionado\(s\)/)).not.toBeInTheDocument();
  });
});

describe("bulk ativar com confirmação e falha parcial honesta", () => {
  it("confirma mostrando a contagem e só ativa quem estava inativo", async () => {
    mocks.games = [
      game({ id: "a", active: true }),
      game({ id: "b", home_team: "Vasco", game_time: "21:00", active: false }),
    ];
    renderManager();
    fireEvent.click(screen.getByLabelText("Selecionar Flamengo x Palmeiras"));
    fireEvent.click(screen.getByLabelText("Selecionar Vasco x Palmeiras"));
    fireEvent.click(screen.getByRole("button", { name: "Ativar" }));
    expect(await screen.findByText(/1 de 2 jogo\(s\) selecionado\(s\)/)).toBeInTheDocument();
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar em 1 jogo/ }));
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(1));
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ id: "b", active: true });
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
  });

  it("quem falha continua selecionado e o aviso diz quantos falharam", async () => {
    mocks.games = [
      game({ id: "a", active: false }),
      game({ id: "b", home_team: "Vasco", game_time: "21:00", active: false }),
    ];
    mocks.mutateAsync.mockImplementation(async ({ id }: { id: string }) => {
      if (id === "b") throw new Error("rls negou");
    });
    renderManager();
    fireEvent.click(screen.getByLabelText("Selecionar Flamengo x Palmeiras"));
    fireEvent.click(screen.getByLabelText("Selecionar Vasco x Palmeiras"));
    fireEvent.click(screen.getByRole("button", { name: "Ativar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Aplicar em 2 jogo/ }));
    await waitFor(() => expect(mocks.toastWarning).toHaveBeenCalled());
    expect(mocks.toastWarning.mock.calls[0][0]).toContain("1 ok, 1 com erro");
    expect(await screen.findByText("1 selecionado(s)")).toBeInTheDocument();
  });
});

describe("bulk canal + autocomplete inline", () => {
  it("substituir canais em massa usa a mutação existente por jogo", async () => {
    mocks.games = [
      game({ id: "a", channels: ["Globo"] }),
      game({ id: "b", home_team: "Vasco", game_time: "21:00", channels: ["Band"] }),
    ];
    renderManager();
    fireEvent.click(screen.getByLabelText("Selecionar Flamengo x Palmeiras"));
    fireEvent.click(screen.getByLabelText("Selecionar Vasco x Palmeiras"));
    fireEvent.change(screen.getByLabelText("Canal para aplicar em massa"), {
      target: { value: "premierefc" },
    });
    // alias sugere o nome oficial
    fireEvent.mouseDown(await screen.findByRole("button", { name: /Premiere/ }));
    fireEvent.click(screen.getByRole("button", { name: "Substituir" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar canal" }));
    expect(await screen.findByText(/substitui os canais por/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar em 2 jogo/ }));
    await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(2));
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ id: "a", channels: ["Premiere"] });
    expect(mocks.mutateAsync).toHaveBeenCalledWith({ id: "b", channels: ["Premiere"] });
  });

  it("edição inline sugere canal cadastrado e mantém texto livre", async () => {
    mocks.games = [game({ id: "a", channels: ["Globo"] })];
    renderManager();
    fireEvent.click(screen.getByLabelText("Editar jogo"));
    const input = screen.getByLabelText("Canais do jogo") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Globo, spo" } });
    fireEvent.mouseDown(await screen.findByRole("button", { name: /SporTV/ }));
    expect(input.value).toBe("Globo, SporTV, ");
    // texto livre continua digitável/salvável
    fireEvent.change(input, { target: { value: "Globo, SporTV, Canal Novo XYZ" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    expect(mocks.mutate).toHaveBeenCalledWith(
      { id: "a", channels: ["Globo", "SporTV", "Canal Novo XYZ"] },
      expect.anything(),
    );
  });
});
