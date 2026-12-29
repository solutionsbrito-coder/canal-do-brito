import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { DailyGame } from "@/hooks/useDailyGames";

// Menu ⋯ em jogo AO VIVO (sem sino): o defeito era o menu manual
// absolute ser cortado pelo overflow-hidden do card. Com Radix em
// Portal, o conteúdo vive fora do <article> do card.

const { mockToggleTeam, mockToggleCompetition, mockToast } = vi.hoisted(() => ({
  mockToggleTeam: vi.fn(),
  mockToggleCompetition: vi.fn(),
  mockToast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock("@/hooks/usePushSubscription", () => ({
  usePushSubscription: () => ({
    permission: "default" as NotificationPermission,
    refreshPermission: () => "default" as NotificationPermission,
    settingsLoading: false,
    isSupported: true,
    subscribeDevice: vi.fn(async () => ({ ok: true as const })),
    addGameReminderWithReason: vi.fn(async () => ({ ok: true as const })),
    removeGameReminder: vi.fn(async () => true),
  }),
}));

vi.mock("@/hooks/useRemindedGames", () => ({
  useRemindedGames: () => ({
    reminded: new Set<string>(),
    markReminded: vi.fn(),
    unmarkReminded: vi.fn(),
  }),
}));

vi.mock("@/hooks/useMeuCanal", () => ({
  useMeuCanal: () => ({
    prefs: {},
    toggleTeam: mockToggleTeam,
    toggleSport: vi.fn(),
    toggleCompetition: mockToggleCompetition,
  }),
}));

vi.mock("@/lib/meuCanal", () => ({
  isTeamFollowed: () => false,
  isSportFollowed: () => false,
  isCompetitionFollowed: () => false,
  toggleFollowTeam: (prefs: unknown) => prefs,
  toggleFollowCompetition: (prefs: unknown) => prefs,
}));

vi.mock("@/lib/segmentPush", () => ({
  loadSegmentEnabled: () => false,
  saveSegmentEnabled: vi.fn(),
  syncSegmentPreferences: vi.fn(async () => undefined),
}));

vi.mock("@/lib/installPrompt", () => ({
  markInstallEngaged: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: vi.fn(async () => ({ error: null })) },
}));

// Jogo ao vivo: sem sino e sem "Adicionar à agenda" no menu.
vi.mock("@/lib/gameUtils", () => ({
  getMinutesUntilStart: () => -30,
  isGameCurrentlyLive: () => true,
  SPORT_LABEL: { futebol: "Futebol" },
}));

vi.mock("@/components/agenda/public/highlightsCuration", () => ({
  detectedSport: () => "futebol",
}));

vi.mock("@/lib/ics", () => ({
  downloadGameIcs: vi.fn(),
}));

vi.mock("@/lib/shareCard", () => ({
  renderGameSharePng: vi.fn(async () => new Blob(["png"], { type: "image/png" })),
  shareImage: vi.fn(async () => "shared" as const),
}));

vi.mock("sonner", () => ({
  toast: mockToast,
}));

import { GameActions } from "../GameActions";

const liveGame: DailyGame = {
  id: "g-live",
  date: "2026-10-28",
  home_team: "Teste A",
  away_team: "Teste B",
  competition: "Teste",
  competition_detail: null,
  game_time: "12:40",
  channels: [],
  is_live: true,
  is_womens: false,
  active: true,
  archived: false,
  status_short: "",
  elapsed_minutes: 30,
  publish_at: null,
  sport_type: "football",
  created_at: "",
};

// Radix no jsdom: sem pointer capture/scrollIntoView nativos.
beforeEach(() => {
  vi.clearAllMocks();
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => {};
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {};
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => {};
  }
});

function renderInCard() {
  render(
    <article className="overflow-hidden">
      <GameActions game={liveGame} />
    </article>,
  );
  return screen.getByRole("button", { name: "Mais ações para Teste A" });
}

// O trigger Radix abre no pointerdown (botão esquerdo) e por
// teclado (Enter/Espaço/seta). No jsdom o pointerdown sintético não
// abre (sem PointerEvent completo); Enter abre pelo mesmo caminho.
function openMenu(trigger: HTMLElement) {
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
}

describe("GameActions — menu ⋯ (Radix, jogo ao vivo)", () => {
  it("sem sino no jogo ao vivo; menu abre em Portal, fora do article do card", async () => {
    const trigger = renderInCard();
    expect(
      screen.queryByRole("button", { name: /Me avise 15 min antes/ }),
    ).not.toBeInTheDocument();

    openMenu(trigger);

    const menu = await screen.findByRole("menu");
    expect(menu).toBeInTheDocument();
    // Portal: fora do card — o overflow-hidden não corta mais.
    expect(menu.closest("article")).toBeNull();

    expect(
      screen.getByRole("menuitem", { name: "Compartilhar como imagem" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitemcheckbox", { name: "Seguir Teste A" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitemcheckbox", { name: "Seguir Teste B" }),
    ).toBeInTheDocument();
    // Jogo ao vivo não tem agenda (.ics é só para upcoming).
    expect(
      screen.queryByRole("menuitem", { name: /Adicionar .* à agenda/ }),
    ).not.toBeInTheDocument();
  });

  it("Esc fecha o menu e devolve o foco ao trigger ⋯", async () => {
    const trigger = renderInCard();
    openMenu(trigger);
    await screen.findByRole("menu");

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });

  it("clicar em Seguir alterna o follow uma vez e oferece o aviso", async () => {
    const trigger = renderInCard();
    openMenu(trigger);
    const follow = await screen.findByRole("menuitemcheckbox", {
      name: "Seguir Teste A",
    });
    expect(follow).toHaveAttribute("aria-checked", "false");

    fireEvent.click(follow);

    expect(mockToggleTeam).toHaveBeenCalledTimes(1);
    expect(mockToggleTeam).toHaveBeenCalledWith("Teste A");
    expect(mockToast).toHaveBeenCalledWith(
      "Seguindo Teste A",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Ativar aviso" }),
      }),
    );
  });
});
