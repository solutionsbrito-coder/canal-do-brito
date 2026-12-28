import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ScheduleToolbar } from "../ScheduleToolbar";

vi.mock("@/hooks/useChannelMappings", () => ({
  useChannelMappings: () => ({ data: new Map() }),
  CHANNEL_MAPPINGS_QK: ["channel_logo_mappings"] as const,
}));

const baseProps = {
  search: "",
  onSearch: vi.fn(),
  status: "all" as const,
  onStatus: vi.fn(),
  statusCounts: { all: 10, live: 2, soon: 5, ended: 3 },
  sort: "time" as const,
  onSort: vi.fn(),
  channels: [
    { key: "espn", name: "ESPN", count: 4 },
    { key: "sportv", name: "SporTV", count: 3 },
  ],
  channel: null,
  onChannel: vi.fn(),
  filtersOpen: false,
  onToggleFilters: vi.fn(),
  extraFilterCount: 0,
};

describe("ScheduleToolbar (mobile)", () => {
  it("busca com fonte de 16px no mobile para não disparar zoom no iOS", () => {
    render(<ScheduleToolbar {...baseProps} />);
    const input = screen.getByLabelText("Buscar time, competição ou canal");
    expect(input.className).toContain("text-base");
    expect(input.className).toContain("sm:text-[14px]");
  });

  it("canais colapsados atrás de Filtros no mobile, expandem ao abrir", () => {
    const { rerender } = render(<ScheduleToolbar {...baseProps} />);
    const row = screen.getByRole("toolbar", { name: "Filtrar por canal" });
    expect(row.className).toContain("hidden");
    expect(row.className).toContain("md:flex");

    rerender(<ScheduleToolbar {...baseProps} filtersOpen />);
    expect(row.className).toContain("flex");
    expect(row.className).not.toContain("hidden");
  });

  it("botão Filtros mostra contador de ativos e alterna ao tocar", () => {
    const onToggleFilters = vi.fn();
    render(
      <ScheduleToolbar
        {...baseProps}
        extraFilterCount={2}
        onToggleFilters={onToggleFilters}
      />,
    );
    const button = screen.getByRole("button", { name: "Filtros, 2 ativos" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveTextContent("2");
    fireEvent.click(button);
    expect(onToggleFilters).toHaveBeenCalledTimes(1);
  });

  it("chip de status continua chamando onStatus", () => {
    const onStatus = vi.fn();
    render(<ScheduleToolbar {...baseProps} onStatus={onStatus} />);
    fireEvent.click(screen.getByRole("button", { name: "Ao vivo, 2 jogos" }));
    expect(onStatus).toHaveBeenCalledWith("live");
  });
});
