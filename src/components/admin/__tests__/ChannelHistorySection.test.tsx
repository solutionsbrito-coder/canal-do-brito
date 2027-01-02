import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ChannelHistorySection } from "../ChannelHistorySection";

// E6 correção — regressão do cache: expandir, recolher, a fonte ganha a
// linha de delete e expandir de novo IMEDIATAMENTE precisa mostrar a
// remoção. Com staleTime 30_000 a segunda expansão servia a foto antiga
// (falha ao vivo 02/01/2027 01:19, Gazeta); com 0 busca de novo.

const CH = "11111111-1111-1111-1111-111111111111";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  fetches: 0,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: () => ({
          or: () => ({
            order: () => ({
              limit: async () => {
                state.fetches += 1;
                return { data: state.rows, error: null };
              },
            }),
          }),
        }),
      }),
    }),
  },
}));

const created = {
  id: "audit-1",
  action: "create",
  entity: "channel_logo_mappings",
  actor_id: "admin-1",
  created_at: "2027-01-02T01:31:00.000Z",
  payload: { id: CH },
};
const aliasAdded = {
  id: "audit-2",
  action: "create",
  entity: "channel_aliases",
  actor_id: "admin-1",
  created_at: "2027-01-02T04:19:00.000Z",
  payload: { id: "a1", mapping_id: CH, alias: "Teste E6 Apagar" },
};
const aliasRemoved = {
  id: "audit-3",
  action: "delete",
  entity: "channel_aliases",
  actor_id: "admin-1",
  created_at: "2027-01-02T04:19:30.000Z",
  payload: { id: "a1", mapping_id: CH, alias: "Teste E6 Apagar" },
};

function renderSection() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ChannelHistorySection channelId={CH} channelName="Gazeta" />
    </QueryClientProvider>,
  );
}

describe("ChannelHistorySection — busca a cada expansão", () => {
  beforeEach(() => {
    state.rows = [aliasAdded, created];
    state.fetches = 0;
  });

  it("remoção feita entre expansões aparece ao reabrir na hora", async () => {
    renderSection();
    const toggle = screen.getByRole("button", { name: /Histórico deste canal/ });

    fireEvent.click(toggle);
    expect(
      await screen.findByText(/apelido "Teste E6 Apagar" adicionado/),
    ).toBeInTheDocument();
    expect(state.fetches).toBe(1);

    // Recolhe; o apelido é removido (a fonte ganha a linha de delete).
    fireEvent.click(toggle);
    state.rows = [aliasRemoved, aliasAdded, created];

    // Expande de novo imediatamente, sem esperar cache expirar.
    fireEvent.click(toggle);
    expect(
      await screen.findByText(/apelido "Teste E6 Apagar" removido/),
    ).toBeInTheDocument();
    expect(state.fetches).toBe(2);
  });
});
