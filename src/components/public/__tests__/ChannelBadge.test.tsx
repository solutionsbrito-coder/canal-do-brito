import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChannelBadge, ChannelBadgeStatic } from "../ChannelBadge";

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

  it("renders Canal do Brito with special styling and full name", () => {
    render(<ChannelBadge name="Canal do Brito" />);
    expect(screen.getByAltText("Canal do Brito")).toBeInTheDocument();
    expect(screen.getByText("Canal do Brito")).toBeInTheDocument();
  });
});
