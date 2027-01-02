import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const trackMock = vi.fn();
const storeAttributionMock = vi.fn();
vi.mock("@/lib/analytics", () => ({
  track: (...args: unknown[]) => trackMock(...args),
  storeAttribution: (...args: unknown[]) => storeAttributionMock(...args),
}));

import ShareRedirect from "../ShareRedirect";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/s/:slug" element={<ShareRedirect />} />
        <Route path="/assinar" element={<div>Página Assinar</div>} />
        <Route path="/programacao" element={<div>Programação</div>} />
        <Route path="/" element={<div>Home</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ShareRedirect — slug assinar (apresentação, lote 4)", () => {
  beforeEach(() => {
    trackMock.mockClear();
    storeAttributionMock.mockClear();
  });

  it("/s/assinar?c=apresentacao abre /assinar e mede a origem", () => {
    renderAt("/s/assinar?c=apresentacao");
    expect(screen.getByText("Página Assinar")).toBeInTheDocument();
    expect(storeAttributionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        utm_campaign: "share-assinar",
        utm_content: "apresentacao",
        tab: "assinar",
        tab_slug: "assinar",
        landing_path: "/assinar",
        via: "short-link",
      }),
    );
    expect(trackMock).toHaveBeenCalledWith(
      "landing_with_utm",
      expect.objectContaining({
        utm_campaign: "share-assinar",
        utm_content: "apresentacao",
      }),
    );
  });

  it("slug de aba continua funcionando como antes", () => {
    renderAt("/s/programacao?c=quick-schedule");
    expect(screen.getByText("Programação")).toBeInTheDocument();
    expect(trackMock).toHaveBeenCalledWith(
      "landing_with_utm",
      expect.objectContaining({
        utm_campaign: "share-programacao",
        utm_content: "quick-schedule",
        tab: "schedule",
      }),
    );
  });

  it("slug desconhecido continua caindo na home sem atribuição", () => {
    renderAt("/s/nao-existe?c=apresentacao");
    expect(screen.getByText("Home")).toBeInTheDocument();
    expect(storeAttributionMock).not.toHaveBeenCalled();
    expect(trackMock).toHaveBeenCalledWith(
      "landing_with_unknown_slug",
      expect.objectContaining({ slug: "nao-existe" }),
    );
  });
});
