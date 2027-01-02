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

vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({ data: undefined }),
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
    const cta = screen.getAllByRole("link", { name: /Pedir teste grátis/i })[0];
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
    expect(screen.getAllByText("R$ 35").length).toBeGreaterThanOrEqual(2); // hero + plano
    expect(screen.getByText("5.000+")).toBeInTheDocument();
    const assinar = screen.getAllByRole("link", { name: /^Assinar agora$/ });
    expect(assinar.length).toBeGreaterThanOrEqual(2); // hero + plano
    fireEvent.click(assinar[1]); // plano (pricing)
    expect(trackMock).toHaveBeenCalledWith("assinar_cta_click", {
      placement: "pricing",
    });
  });

  it("HBO Max (não Max), sem selo MAIS POPULAR, hero e 3 passos", () => {
    renderAssinar();
    expect(screen.getAllByText("HBO Max").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("Max")).toBeNull();
    expect(screen.queryByText(/MAIS POPULAR/)).toBeNull();
    expect(screen.getByText(/TV completa e streaming/)).toBeInTheDocument();
    expect(screen.getByText("COMO FUNCIONA")).toBeInTheDocument();
    expect(screen.getByText("Peça pelo WhatsApp")).toBeInTheDocument();
    expect(screen.getByText(/Custo total, sem surpresa/)).toBeInTheDocument();
  });

  it("CTA final tem botão e mede placement final", () => {
    renderAssinar();
    const final = screen.getAllByRole("link", { name: /Assinar agora · R\$ 35\/mês/ })[0];
    fireEvent.click(final);
    expect(trackMock).toHaveBeenCalledWith("assinar_cta_click", {
      placement: "final",
    });
  });

  it("todos os CTAs wa.me apontam para o número do dono, sem placeholder", () => {
    const { container } = renderAssinar();
    const waLinks = Array.from(
      container.querySelectorAll<HTMLAnchorElement>('a[href*="wa.me"]'),
    );
    // hero, plano, faixa de teste, CTA final, botão fixo, suporte…
    expect(waLinks.length).toBeGreaterThanOrEqual(5);
    for (const link of waLinks) {
      expect(link.getAttribute("href")).toMatch(
        /^https:\/\/wa\.me\/5511940759046(\?text=|$)/,
      );
      expect(link.getAttribute("href")).not.toContain("999999999");
    }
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
  it("grade buscável: busca sem acento, filtro e estado vazio (lote 3)", () => {
    renderAssinar();
    const busca = screen.getByPlaceholderText(/Buscar canal ou plataforma/);
    fireEvent.change(busca, { target: { value: "caze" } });
    expect(screen.getByText("CazéTV")).toBeInTheDocument();
    expect(screen.queryByText("Netflix")).toBeNull();
    fireEvent.change(busca, { target: { value: "canal-que-nao-existe" } });
    expect(screen.getByText(/Nenhum canal ou plataforma/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(screen.getByText("Netflix")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Streaming" }));
    expect(screen.getByText("HBO Max")).toBeInTheDocument();
    expect(screen.queryByText("CazéTV")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Canais" }));
    expect(screen.getByText("CazéTV")).toBeInTheDocument();
    expect(screen.queryByText("Netflix")).toBeNull();
  });

  it("seletor de aparelho mostra caminho honesto e CTA do teste (lote 3)", () => {
    renderAssinar();
    // padrão: Smart TV com taxa da loja declarada
    expect(screen.getByText(/No Smart TV/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Celular/ }));
    expect(screen.getByText(/ativação por MAC ou QR Code/)).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: /Pedir teste para este aparelho/ });
    expect(cta.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/5511940759046\?text=/);
    expect(decodeURIComponent(cta.getAttribute("href") ?? "")).toContain("Meu aparelho é Celular");
    fireEvent.click(cta);
    expect(trackMock).toHaveBeenCalledWith("assinar_cta_click", {
      placement: "teste-aparelho",
    });
  });
});
