import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormatComposer } from "../whatsapp/FormatComposer";
import { DIVULGAR_STORAGE_KEY } from "../whatsapp/readyTexts";

vi.mock("@/hooks/useMovies", () => ({ useActiveMovies: () => ({ data: [] }) }));
vi.mock("@/hooks/useSeries", () => ({ useActiveSeries: () => ({ data: [] }) }));
vi.mock("@/hooks/useNewsReleases", () => ({ useActiveNewsReleases: () => ({ data: [] }) }));
vi.mock("@/hooks/useChannelMappings", () => ({ useChannelMappings: () => ({ data: undefined }) }));

const TODAY = "2026-12-29";

const renderComposer = () =>
  render(
    <FormatComposer
      games={[]}
      gamesLoading={false}
      dateStr={TODAY}
      todayStr={TODAY}
      siteUrl="https://canaldobrito.site"
    />,
  );

describe("FormatComposer — prefill de divulgação (Novidades → WhatsApp)", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("consome o prefill uma vez, mostra o texto com link rastreado e avisa para revisar", () => {
    window.sessionStorage.setItem(DIVULGAR_STORAGE_KEY, JSON.stringify({
      title: "Duna 2",
      text: "🆕 *Novidade no Canal do Brito*\n\n🎬 *Duna 2* (2024)\n\nConfira no catálogo:\n👉 {LINK}",
    }));

    renderComposer();

    expect(screen.getByText(/Texto de divulgação de/)).toBeInTheDocument();
    expect(screen.getByText(/nada foi enviado automaticamente/)).toBeInTheDocument();
    // Prévia com {LINK} já substituído pelo link rastreado de filmes/séries.
    expect(screen.getAllByText(/Duna 2/).length).toBeGreaterThan(0);
    const preview = screen.getByLabelText("Prévia da mensagem");
    expect(preview.textContent).not.toContain("{LINK}");
    expect(preview.textContent).toContain("canaldobrito.site");
    // Uso único: storage apagado na leitura.
    expect(window.sessionStorage.getItem(DIVULGAR_STORAGE_KEY)).toBeNull();
  });

  it("copiar/enviar pede confirmação com o aviso do prefill (revisão manual)", () => {
    window.sessionStorage.setItem(DIVULGAR_STORAGE_KEY, JSON.stringify({
      title: "Duna 2",
      text: "🎬 *Duna 2*\n\n👉 {LINK}",
    }));
    renderComposer();

    fireEvent.click(screen.getByRole("button", { name: /Enviar mensagem Filmes\/Séries no WhatsApp/ }));
    expect(screen.getByText(/Confira antes de enviar/)).toBeInTheDocument();
    expect(screen.getByText(/pré-preenchido a partir da novidade "Duna 2"/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviar mesmo assim" })).toBeInTheDocument();
  });

  it("restaurar padrão descarta o prefill e volta ao texto gerado", () => {
    window.sessionStorage.setItem(DIVULGAR_STORAGE_KEY, JSON.stringify({
      title: "Duna 2",
      text: "🎬 *Duna 2*\n\n👉 {LINK}",
    }));
    renderComposer();
    expect(screen.getByText(/Texto de divulgação de/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Restaurar texto padrão" }));
    expect(screen.queryByText(/Texto de divulgação de/)).not.toBeInTheDocument();
  });

  it("sem prefill, nenhum banner de divulgação", () => {
    renderComposer();
    expect(screen.queryByText(/Texto de divulgação de/)).not.toBeInTheDocument();
  });
});
