import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChannelBadge, ChannelBadgeStatic, readableBrandTextColor } from "../ChannelBadge";

vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({ data: new Map() }),
  CHANNEL_MAPPINGS_QK: ["channel_logo_mappings"] as const,
}));

describe("ChannelBadge", () => {
  it("renders known channel name", () => {
    render(<ChannelBadge name="ESPN" />);
    expect(screen.getByText("ESPN")).toBeInTheDocument();
  });

  it("renders SporTV name", () => {
    render(<ChannelBadge name="SporTV" />);
    expect(screen.getByText("SporTV")).toBeInTheDocument();
  });

  it("renders unknown channel with name and initials chip", () => {
    render(<ChannelBadge name="Canal Desconhecido" />);
    const badge = screen.getByText("Canal Desconhecido");
    expect(badge).toBeInTheDocument();
    expect(badge.closest("span")).toHaveTextContent("DES");
  });

  it("renders Prime Video full name (never abbreviated)", () => {
    render(<ChannelBadge name="Prime Video" />);
    expect(screen.getByText("Prime Video")).toBeInTheDocument();
    expect(screen.queryByText("Prime")).toBeNull();
  });

  it("compact usa a abreviação do built-in; sem compact, nome completo", () => {
    const { rerender } = render(<ChannelBadge name="Prime Video" compact />);
    expect(screen.getByText("Prime")).toBeInTheDocument();
    rerender(<ChannelBadge name="Prime Video" />);
    expect(screen.getByText("Prime Video")).toBeInTheDocument();
  });

  it("preview estático renderiza do formulário (nome, cor e abreviação não salvos)", () => {
    render(
      <ChannelBadgeStatic
        name="Canal Novo"
        logoKey="none"
        customUrl={null}
        primaryColor="#ff0000"
        short="CNovo"
        compact
      />,
    );
    // Abreviação digitada aparece no compacto mesmo sem cadastro no banco.
    expect(screen.getByText("CNovo")).toBeInTheDocument();
  });

  it("preview estático sem logo escolhida não usa a logo do banco/built-in", () => {
    render(<ChannelBadgeStatic name="ESPN" logoKey="none" customUrl={null} />);
    expect(screen.queryByAltText("ESPN logo")).toBeNull();
    expect(screen.getByText("ESPN")).toBeInTheDocument();
  });

  describe("readableBrandTextColor (contraste em fundo escuro)", () => {
    it("clareia cor preta (Stock Car) para cinza legível", () => {
      const c = readableBrandTextColor("#000000");
      expect(c).not.toBe("#000000");
      const n = parseInt(c.slice(1), 16);
      expect((n >> 16) & 255).toBeGreaterThan(120);
    });

    it("clareia azul-marinho (Surf Brasil) mantendo o tom azul", () => {
      const c = readableBrandTextColor("#001695");
      const n = parseInt(c.slice(1), 16);
      const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      expect(b).toBeGreaterThan(r);
      expect(b).toBeGreaterThan(150);
    });

    it("cor já clara volta intacta (UOL #ffb400, GETV #c2eb14)", () => {
      expect(readableBrandTextColor("#ffb400")).toBe("#ffb400");
      expect(readableBrandTextColor("#c2eb14")).toBe("#c2eb14");
    });

    it("valor inválido volta como veio", () => {
      expect(readableBrandTextColor("vermelho")).toBe("vermelho");
    });

    it("preview com cor escura não usa a cor crua no texto", () => {
      render(
        <ChannelBadgeStatic name="Stock Car" logoKey="none" customUrl={null} primaryColor="#000000" lightChip />,
      );
      const badge = screen.getByText("Stock Car");
      expect(badge.style.color).not.toBe("rgb(0, 0, 0)");
      expect(badge.style.color).not.toBe("");
    });
  });

  it("renders Canal do Brito with special styling and full name", () => {
    render(<ChannelBadge name="Canal do Brito" />);
    expect(screen.getByAltText("Canal do Brito")).toBeInTheDocument();
    expect(screen.getByText("Canal do Brito")).toBeInTheDocument();
  });
});
