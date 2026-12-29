import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import AdminProgramacao from "../AdminProgramacao";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: "x" } }) }) } },
}));
vi.mock("@/hooks/useBanners", () => ({
  useAllBanners: () => ({ data: [], isLoading: false }),
  useCreateBanner: () => ({ mutateAsync: vi.fn() }),
  useUpdateBanner: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useDeleteBanner: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  CATEGORY_LABELS: { cover: "Capa" },
  CATEGORY_LIST: ["cover"],
}));
vi.mock("@/components/admin/ProgramacaoTexto", () => ({
  ProgramacaoTexto: (props: any) => (
    <div data-testid="programacao-texto" data-selected-date={props.selectedDate} />
  ),
}));
vi.mock("@/components/admin/DailyGamesManager", () => ({
  DailyGamesManager: (props: any) => (
    <div data-testid="daily" data-selected-date={props.selectedDate} data-search={props.search}>
      <button onClick={() => props.onSelectedDateChange("2026-12-31")}>mudar-data</button>
      <button onClick={() => props.onSearchChange("vasco")}>mudar-busca</button>
    </div>
  ),
}));
vi.mock("@/components/admin/ArchivedGamesManager", () => ({ ArchivedGamesManager: () => null }));
vi.mock("@/components/admin/ActivationsStrip", () => ({
  ActivationsStrip: () => <div data-testid="activations-strip" />,
}));
vi.mock("@/components/admin/ScheduleVersionHistory", () => ({ ScheduleVersionHistory: () => null }));
vi.mock("@/components/admin/ExpiredBannersAlert", () => ({ ExpiredBannersAlert: () => null }));
vi.mock("@/components/admin/BannerHealthPanel", () => ({ BannerHealthPanel: () => null }));
vi.mock("@/components/admin/BannerPreviewModal", () => ({ BannerPreviewModal: () => null }));
vi.mock("@/components/admin/BannerCard", () => ({ BannerCard: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

const Probe = () => {
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="url">{loc.pathname + loc.search}</span>
      <button onClick={() => navigate(-1)}>voltar</button>
    </div>
  );
};

const renderAt = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={new QueryClient()}>
        <AdminProgramacao />
        <Probe />
      </QueryClientProvider>
    </MemoryRouter>,
  );

beforeEach(() => vi.clearAllMocks());

describe("AdminProgramacao — estado na URL (Lote C)", () => {
  it("deep-link ?date=&q= alimenta data e busca", () => {
    renderAt("/admin/programacao?date=2026-12-30&q=flamengo");
    expect(screen.getByTestId("daily").dataset.selectedDate).toBe("2026-12-30");
    expect(screen.getByTestId("daily").dataset.search).toBe("flamengo");
    expect(screen.getByTestId("programacao-texto").dataset.selectedDate).toBe("2026-12-30");
    expect(screen.getByTestId("activations-strip")).toBeInTheDocument();
  });

  it("mudar data/busca atualiza a URL preservando o outro param; voltar restaura", () => {
    renderAt("/admin/programacao?date=2026-12-30&q=flamengo");
    fireEvent.click(screen.getByText("mudar-data"));
    expect(screen.getByTestId("url").textContent).toContain("date=2026-12-31");
    expect(screen.getByTestId("url").textContent).toContain("q=flamengo");
    expect(screen.getByTestId("daily").dataset.selectedDate).toBe("2026-12-31");

    fireEvent.click(screen.getByText("voltar"));
    expect(screen.getByTestId("daily").dataset.selectedDate).toBe("2026-12-30");
    expect(screen.getByTestId("daily").dataset.search).toBe("flamengo");

    fireEvent.click(screen.getByText("mudar-busca"));
    expect(screen.getByTestId("url").textContent).toContain("q=vasco");
    expect(screen.getByTestId("url").textContent).toContain("date=2026-12-30");
  });

  it("trocar para Banners preserva date/q e adiciona tab=categories", () => {
    renderAt("/admin/programacao?date=2026-12-30&q=flamengo");
    fireEvent.click(screen.getByText("🖼️ Banners de imagem"));
    const url = screen.getByTestId("url").textContent ?? "";
    expect(url).toContain("tab=categories");
    expect(url).toContain("date=2026-12-30");
    expect(url).toContain("q=flamengo");
    fireEvent.click(screen.getByText("📋 Programação"));
    expect(screen.getByTestId("daily").dataset.selectedDate).toBe("2026-12-30");
    expect(screen.getByTestId("daily").dataset.search).toBe("flamengo");
  });
});
