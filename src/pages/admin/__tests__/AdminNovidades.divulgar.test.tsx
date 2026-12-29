import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import AdminNovidades from "../AdminNovidades";
import { DIVULGAR_STORAGE_KEY } from "@/components/admin/whatsapp/readyTexts";

let itemList: any[] = [];

vi.mock("@/hooks/useTMDB", () => ({
  useTMDBSearch: () => ({
    results: [], loading: false,
    search: vi.fn(), setResults: vi.fn(), fetchDetails: vi.fn(),
  }),
}));

vi.mock("@/hooks/useNewsReleases", () => ({
  useAllNewsReleases: () => ({ data: itemList, isLoading: false }),
  useAddNewsRelease: () => ({ mutateAsync: vi.fn() }),
  useToggleNewsRelease: () => ({ mutate: vi.fn() }),
  useDeleteNewsRelease: () => ({ mutate: vi.fn() }),
  useReorderNewsReleases: () => ({ mutate: vi.fn() }),
  useUpdateNewsRelease: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
}));

vi.mock("@/hooks/useRealtimeContent", () => ({
  useRealtimeSeries: () => undefined,
  useRealtimeNewsReleases: () => undefined,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const wrap = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/admin/novidades"]}>
        <Routes>
          <Route path="/admin/novidades" element={<AdminNovidades />} />
          <Route path="/admin/whatsapp" element={<div>TELA WHATSAPP</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const baseItem = (overrides: any = {}) => ({
  id: "1", tmdb_id: 100, title: "Duna 2", active: true,
  content_type: "movie", badge_type: "novidade", image_url: null, backdrop_url: null,
  year: 2024, genres: "Ficção", display_order: 0, runtime: 165, seasons: null,
  overview: null, rating: 8.2, tagline: null, added_by: null,
  created_at: "2026-12-01T12:00:00-03:00", publish_at: null, expires_at: null,
  ...overrides,
});

describe("AdminNovidades — recentes primeiro + Divulgar", () => {
  beforeEach(() => {
    itemList = [];
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("lista os mais recentes primeiro por padrão (created_at desc)", () => {
    itemList = [
      baseItem({ id: "1", title: "Filme Antigo", display_order: 0, created_at: "2026-11-01T12:00:00-03:00" }),
      baseItem({ id: "2", title: "Filme Novo", display_order: 1, created_at: "2026-12-29T12:00:00-03:00" }),
      baseItem({ id: "3", title: "Filme do Meio", display_order: 2, created_at: "2026-12-15T12:00:00-03:00" }),
    ];
    wrap();
    const titles = screen.getAllByText(/Filme (Antigo|Novo|do Meio)/).map((el) => el.textContent);
    expect(titles).toEqual(["Filme Novo", "Filme do Meio", "Filme Antigo"]);
  });

  it("Divulgar grava o prefill e navega para o WhatsApp (sem enviar nada)", () => {
    itemList = [baseItem()];
    wrap();

    fireEvent.click(screen.getByRole("button", { name: "Divulgar Duna 2 no WhatsApp" }));

    expect(screen.getByText("TELA WHATSAPP")).toBeInTheDocument();
    const raw = window.sessionStorage.getItem(DIVULGAR_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const payload = JSON.parse(raw!);
    expect(payload.title).toBe("Duna 2");
    expect(payload.text).toContain("Duna 2");
    expect(payload.text).toContain("{LINK}");
  });

  it("item inativo não pode ser divulgado (público não vê)", () => {
    itemList = [baseItem({ active: false })];
    wrap();
    expect(screen.getByRole("button", { name: "Divulgar Duna 2 no WhatsApp" })).toBeDisabled();
  });

  it("item agendado para o futuro não pode ser divulgado ainda", () => {
    itemList = [baseItem({ publish_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString() })];
    wrap();
    expect(screen.getByRole("button", { name: "Divulgar Duna 2 no WhatsApp" })).toBeDisabled();
  });
});
