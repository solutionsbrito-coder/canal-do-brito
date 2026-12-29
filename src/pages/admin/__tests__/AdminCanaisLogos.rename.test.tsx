import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import AdminCanaisLogos from "../AdminCanaisLogos";

const ROW = {
  id: "m1",
  name: "Canal Antigo",
  name_normalized: "canalantigo",
  logo_key: "espn",
  short: null,
  active: true,
  custom_logo_url: null,
  light_chip: false,
  sort_order: 0,
  channel_type: "outro",
  primary_color: null,
};

const state = vi.hoisted(() => ({
  updates: [] as Array<{ table: string; payload: any }>,
  aliasInserts: [] as any[],
  aliasInsertError: null as null | { message: string },
  collisions: [] as any[],
}));

vi.mock("@/integrations/supabase/client", () => {
  const makeQuery = (table: string) => {
    const q: any = {
      _filters: {} as Record<string, any>,
      select: vi.fn(() => q),
      eq: vi.fn((col: string, val: any) => {
        q._filters[col] = val;
        return q;
      }),
      order: vi.fn(() => q),
      maybeSingle: vi.fn(async () => {
        if (table === "channel_logo_mappings" && q._filters.id) {
          return { data: { name: "Canal Antigo", name_normalized: "canalantigo" }, error: null };
        }
        return { data: null, error: null }; // sem colisão de name_normalized
      }),
      then: (resolve: any) =>
        resolve({
          data: table === "channel_logo_mappings" ? [ROW] : [],
          error: null,
        }),
      update: vi.fn((payload: any) => {
        state.updates.push({ table, payload });
        return { eq: vi.fn(async () => ({ error: null })) };
      }),
      upsert: vi.fn(async () => ({ data: { id: "novo" }, error: null })),
      insert: vi.fn(async (payload: any) => {
        if (table === "channel_aliases") {
          state.aliasInserts.push(payload);
          return { error: state.aliasInsertError };
        }
        return { error: null };
      }),
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    };
    return q;
  };
  return {
    supabase: {
      from: vi.fn((table: string) => makeQuery(table)),
      rpc: vi.fn(async () => ({ data: state.collisions, error: null })),
      storage: { from: () => ({ list: vi.fn(async () => ({ data: [], error: null })) }) },
    },
  };
});

vi.mock("@/hooks/useDiscoveredChannels", () => ({
  useDiscoveredChannels: () => ({
    isLoading: false,
    refetch: vi.fn(),
    all: [],
    orphans: [],
    mapped: [],
    builtin: [],
    coverage: 100,
    weightedCoverage: 100,
    totalGames: 0,
    coveredGames: 0,
    topOrphans: [],
  }),
}));

vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({ data: new Map() }),
  useChannelAliases: () => ({ data: [], isLoading: false }),
  CHANNEL_MAPPINGS_QK: ["channel_logo_mappings"] as const,
  CHANNEL_ALIASES_QK: ["channel_aliases"] as const,
}));

vi.mock("@/components/admin/ChannelPreviewStage", () => ({
  ChannelPreviewStage: () => <div data-testid="preview-stage" />,
}));
vi.mock("@/components/admin/ChannelLogoUpload", () => ({
  ChannelLogoUpload: () => <div data-testid="upload" />,
}));

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: toastMock }));

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminCanaisLogos />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

const renameAndSave = async () => {
  renderPage();
  fireEvent.click(await screen.findByRole("button", { name: /^Editar$/i }, { timeout: 5000 }));
  const nameInput = await screen.findByLabelText(/Nome do canal/i, {}, { timeout: 5000 });
  fireEvent.change(nameInput, { target: { value: "Canal Novo" } });
  // O formulário avisa antes de salvar que o nome antigo vira apelido.
  expect(screen.getByText(/nome antigo “Canal Antigo” vira apelido/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /^Salvar/i }));
};

describe("AdminCanaisLogos – renomear cria alias do nome antigo", () => {
  beforeEach(() => {
    state.updates = [];
    state.aliasInserts = [];
    state.aliasInsertError = null;
    state.collisions = [];
    toastMock.success.mockReset();
    toastMock.error.mockReset();
  });

  it("salva o nome novo e mantém o antigo como apelido", async () => {
    await renameAndSave();
    await waitFor(() => expect(toastMock.success).toHaveBeenCalled(), { timeout: 5000 });
    expect(String(toastMock.success.mock.calls[0][0])).toMatch(
      /"Canal Antigo" mantido como apelido/,
    );
    expect(state.updates[0].payload).toMatchObject({
      name: "Canal Novo",
      name_normalized: "canalnovo",
    });
    expect(state.aliasInserts).toEqual([
      { mapping_id: "m1", alias: "Canal Antigo", alias_normalized: "canalantigo" },
    ]);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("se o apelido falhar, desfaz a renomeação e avisa (nada em silêncio)", async () => {
    state.aliasInsertError = { message: "duplicate key" };
    await renameAndSave();
    await waitFor(() => expect(toastMock.error).toHaveBeenCalled(), { timeout: 5000 });
    expect(String(toastMock.error.mock.calls[0][0])).toMatch(/renomeação foi desfeita/);
    // Update do nome novo + update de reversão para o nome antigo.
    expect(state.updates).toHaveLength(2);
    expect(state.updates[1].payload).toEqual({
      name: "Canal Antigo",
      name_normalized: "canalantigo",
    });
    expect(toastMock.success).not.toHaveBeenCalled();
  });

  it("conflito de apelido aborta antes de gravar qualquer coisa", async () => {
    state.collisions = [
      { collision_type: "alias", conflicting_value: "Canal Novo", mapping_name: "Outro Canal" },
    ];
    await renameAndSave();
    await waitFor(() => expect(toastMock.error).toHaveBeenCalled(), { timeout: 5000 });
    expect(String(toastMock.error.mock.calls[0][0])).toMatch(/Não renomeei/);
    expect(state.updates).toHaveLength(0);
    expect(state.aliasInserts).toHaveLength(0);
    expect(toastMock.success).not.toHaveBeenCalled();
  });
});
