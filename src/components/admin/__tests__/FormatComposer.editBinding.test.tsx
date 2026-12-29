import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  FormatComposer,
  applyWppEdit,
  removeWppEdit,
  getWppEditState,
  buildWppShareWarnings,
  hashWppText,
  type WppManualEdits,
} from "../whatsapp/FormatComposer";
import type { DailyGame } from "@/hooks/useDailyGames";

vi.mock("@/hooks/useMovies", () => ({ useActiveMovies: () => ({ data: [] }) }));
vi.mock("@/hooks/useSeries", () => ({ useActiveSeries: () => ({ data: [] }) }));
vi.mock("@/hooks/useNewsReleases", () => ({ useActiveNewsReleases: () => ({ data: [] }) }));
vi.mock("@/hooks/useChannelMappings", () => ({ useChannelMappings: () => ({ data: undefined }) }));

const TODAY = "2026-12-29";
const TOMORROW = "2026-12-30";

const game = (over: Partial<DailyGame> = {}): DailyGame => ({
  id: Math.random().toString(),
  date: TODAY,
  home_team: "Flamengo",
  away_team: "Palmeiras",
  competition: "Brasileirão",
  competition_detail: null,
  game_time: "21:30:00",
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

const todayGames = [game()];
const tomorrowGames = [
  game({ date: TOMORROW, home_team: "Corinthians", away_team: "São Paulo" }),
];

const composer = (dateStr: string, games: DailyGame[]) => (
  <FormatComposer
    games={games}
    gamesLoading={false}
    dateStr={dateStr}
    todayStr={TODAY}
    siteUrl="https://canaldobrito.site"
  />
);

describe("edição amarrada a data+formato (helpers)", () => {
  it("editar hoje não vaza para amanhã nem para outro formato", () => {
    let edits: WppManualEdits = {};
    edits = applyWppEdit(edits, TODAY, "completa", "LISTA EDITADA DE HOJE", "gerado hoje");

    const hoje = getWppEditState(edits, TODAY, "completa", "gerado hoje");
    expect(hoje.editedText).toBe("LISTA EDITADA DE HOJE");
    expect(hoje.isEdited).toBe(true);
    expect(hoje.programmingChanged).toBe(false);

    // Amanhã, mesmo formato: sem edição própria, vale o gerado de amanhã.
    const amanha = getWppEditState(edits, TOMORROW, "completa", "gerado amanhã");
    expect(amanha.editedText).toBeUndefined();
    expect(amanha.isEdited).toBe(false);

    // Hoje, outro formato: também sem edição.
    const curta = getWppEditState(edits, TODAY, "curta", "gerado curta");
    expect(curta.editedText).toBeUndefined();
  });

  it("cada data guarda a sua própria edição e restaurar só limpa aquela chave", () => {
    let edits: WppManualEdits = {};
    edits = applyWppEdit(edits, TODAY, "completa", "edição hoje", "gerado hoje");
    edits = applyWppEdit(edits, TOMORROW, "completa", "edição amanhã", "gerado amanhã");

    expect(getWppEditState(edits, TODAY, "completa", "gerado hoje").editedText).toBe("edição hoje");
    expect(getWppEditState(edits, TOMORROW, "completa", "gerado amanhã").editedText).toBe("edição amanhã");

    edits = removeWppEdit(edits, TODAY, "completa");
    expect(getWppEditState(edits, TODAY, "completa", "gerado hoje").editedText).toBeUndefined();
    expect(getWppEditState(edits, TOMORROW, "completa", "gerado amanhã").editedText).toBe("edição amanhã");
  });

  it("programação mudou desde a edição: base é a da primeira edição e não se atualiza ao digitar", () => {
    let edits: WppManualEdits = {};
    edits = applyWppEdit(edits, TODAY, "completa", "editado v1", "gerado v1");
    // Programação muda (gerado v2) e o admin continua digitando:
    edits = applyWppEdit(edits, TODAY, "completa", "editado v2", "gerado v2");

    const state = getWppEditState(edits, TODAY, "completa", "gerado v2");
    expect(state.programmingChanged).toBe(true);
    expect(edits[`${TODAY}|completa`].baseHash).toBe(hashWppText("gerado v1"));

    // Se o gerado voltar ao original, o aviso some.
    expect(getWppEditState(edits, TODAY, "completa", "gerado v1").programmingChanged).toBe(false);
  });
});

describe("buildWppShareWarnings", () => {
  const base = { dateStr: TODAY, todayStr: TODAY, isContent: false, isEdited: false, programmingChanged: false };

  it("hoje, sem edição: nenhum aviso", () => {
    expect(buildWppShareWarnings(base)).toEqual([]);
  });

  it("editado e programação mudou geram avisos próprios", () => {
    const warnings = buildWppShareWarnings({ ...base, isEdited: true, programmingChanged: true });
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toMatch(/programação mudou desde a edição/i);
    expect(warnings[1]).toMatch(/editada manualmente/i);
  });

  it("data futura e data passada avisam que não é hoje", () => {
    expect(buildWppShareWarnings({ ...base, dateStr: TOMORROW })[0]).toMatch(/30\/12.*data futura.*não a de hoje/i);
    expect(buildWppShareWarnings({ ...base, dateStr: "2026-12-28" })[0]).toMatch(/28\/12.*já passou/i);
  });

  it("formato de catálogo não avisa de data", () => {
    expect(buildWppShareWarnings({ ...base, dateStr: TOMORROW, isContent: true })).toEqual([]);
  });
});

describe("FormatComposer (render)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("editar a Completa de hoje, trocar para amanhã mostra a lista de amanhã; voltar restaura a edição de hoje", () => {
    const { rerender } = render(composer(TODAY, todayGames));
    expect(screen.getByText(/Flamengo/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /editar mensagem antes de enviar/i }));
    fireEvent.change(screen.getByLabelText(/editar mensagem/i), {
      target: { value: "LISTA EDITADA DE HOJE" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ver prévia da mensagem/i }));
    expect(screen.getByText(/LISTA EDITADA DE HOJE/)).toBeInTheDocument();
    expect(screen.getByText(/editado manualmente/i)).toBeInTheDocument();

    // Troca para amanhã: NUNCA a edição de hoje — o gerado de amanhã.
    rerender(composer(TOMORROW, tomorrowGames));
    expect(screen.queryByText(/LISTA EDITADA DE HOJE/)).not.toBeInTheDocument();
    expect(screen.getByText(/Corinthians/)).toBeInTheDocument();
    expect(screen.queryByText(/editado manualmente/i)).not.toBeInTheDocument();

    // Volta para hoje: a edição de hoje continua lá.
    rerender(composer(TODAY, todayGames));
    expect(screen.getByText(/LISTA EDITADA DE HOJE/)).toBeInTheDocument();
  });

  it("se a programação mudar depois da edição, mostra o aviso de edição desatualizada", () => {
    const { rerender } = render(composer(TODAY, todayGames));
    fireEvent.click(screen.getByRole("button", { name: /editar mensagem antes de enviar/i }));
    fireEvent.change(screen.getByLabelText(/editar mensagem/i), {
      target: { value: "LISTA EDITADA DE HOJE" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ver prévia da mensagem/i }));
    expect(screen.queryByText(/programação mudou desde a edição/i)).not.toBeInTheDocument();

    // Um jogo novo entra na programação de hoje depois da edição.
    const changedGames = [...todayGames, game({ home_team: "Grêmio", away_team: "Inter", game_time: "19:00:00" })];
    rerender(composer(TODAY, changedGames));
    expect(screen.getByText(/programação mudou desde a edição/i)).toBeInTheDocument();
    // A edição continua visível (não é substituída em silêncio).
    expect(screen.getByText(/LISTA EDITADA DE HOJE/)).toBeInTheDocument();
  });

  it("enviar mensagem de amanhã pede confirmação com o aviso de data antes de abrir o WhatsApp", () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
    render(composer(TOMORROW, tomorrowGames));

    fireEvent.click(screen.getByRole("button", { name: /enviar mensagem .* no whatsapp/i }));
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.getByText(/confira antes de enviar/i)).toBeInTheDocument();
    expect(screen.getByText(/data futura.*não a de hoje/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /cancelar/i }));
    expect(screen.queryByText(/confira antes de enviar/i)).not.toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /enviar mensagem .* no whatsapp/i }));
    fireEvent.click(screen.getByRole("button", { name: /enviar mesmo assim/i }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(String(openSpy.mock.calls[0][0])).toContain("wa.me");
  });
});
