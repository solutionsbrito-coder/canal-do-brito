import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Assinar from "../Assinar";
import { PromoStrip } from "@/components/public/PromoStrip";
import { PremiumCTA } from "@/components/public/cinema/PremiumCTA";

// Lote Assinar (decisões do dono 02/01/2027): teste grátis de 3 horas,
// somente 1 dispositivo por assinatura, contagem regressiva fora.
// Indicação, prova social e preço intactos.

const trackMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useSettings", () => ({
  useSettings: () => ({ data: undefined }),
}));

vi.mock("@/lib/analytics", () => ({
  track: trackMock,
}));

beforeEach(() => {
  trackMock.mockClear();
  // jsdom não tem IntersectionObserver (sticky CTA da página).
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver =
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
});

const renderAssinar = () =>
  render(
    <MemoryRouter>
      <Assinar />
    </MemoryRouter>,
  );

describe("Assinar — lote teste 3h / 1 dispositivo / sem contagem", () => {
  it("não mostra contagem regressiva nem Multi-telas", () => {
    renderAssinar();
    expect(screen.queryByText(/Oferta por tempo limitado/i)).toBeNull();
    expect(screen.queryByText(/Expira hoje/i)).toBeNull();
    expect(screen.queryByText(/Multi-telas/i)).toBeNull();
  });

  it("mostra teste grátis de 3 horas, 1 dispositivo e FAQ do teste", () => {
    renderAssinar();
    expect(screen.getByText("Teste grátis de 3 horas")).toBeInTheDocument();
    expect(
      screen.getByText(/Peça pelo WhatsApp e assista antes de assinar/i),
    ).toBeInTheDocument();
    // chip + apoio da seção de aparelhos + informações importantes
    expect(screen.getAllByText(/1 dispositivo/).length).toBeGreaterThanOrEqual(3);
    expect(
      screen.getByText(/Escolha o aparelho: cada assinatura funciona em 1 dispositivo/),
    ).toBeInTheDocument();
    expect(screen.getByText("Tem teste grátis?")).toBeInTheDocument();
    expect(
      screen.getByText(/Ou comece pelo teste grátis de 3 horas/),
    ).toBeInTheDocument();
  });

  it("CTA do teste abre WhatsApp com mensagem do teste e mede placement teste", () => {
    renderAssinar();
    const cta = screen.getByRole("link", { name: /Pedir teste grátis/i });
    expect(cta.getAttribute("href")).toContain("https://wa.me/5511940759046?text=");
    expect(decodeURIComponent(cta.getAttribute("href") ?? "")).toContain(
      "teste grátis de 3 horas",
    );
    fireEvent.click(cta);
    expect(trackMock).toHaveBeenCalledWith("assinar_cta_click", {
      placement: "teste",
    });
  });

  it("CTAs de assinatura intactos (pricing/sticky, preço e prova social)", () => {
    renderAssinar();
    expect(screen.getByText("R$ 35")).toBeInTheDocument();
    expect(screen.getByText("5.000+")).toBeInTheDocument();
    const assinar = screen.getAllByRole("link", { name: /Assinar agora/i });
    expect(assinar.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(assinar[0]);
    expect(trackMock).toHaveBeenCalledWith("assinar_cta_click", {
      placement: "pricing",
    });
  });

  it("PromoStrip e PremiumCTA sem 'SEM LIMITES'", () => {
    const { container } = render(
      <MemoryRouter>
        <PromoStrip />
        <PremiumCTA />
      </MemoryRouter>,
    );
    expect(container.textContent).not.toMatch(/SEM LIMITES/);
    expect(container.textContent).toMatch(/ACESSE TUDO EM UM SÓ LUGAR/);
    expect(container.textContent).toMatch(/ASSISTA TUDO EM UM SÓ LUGAR/);
  });
});
