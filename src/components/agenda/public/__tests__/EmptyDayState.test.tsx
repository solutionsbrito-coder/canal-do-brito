import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { EmptyDayState } from "../EmptyDayState";

describe("EmptyDayState", () => {
  it("amanhã vazio explica que a agenda ainda não foi publicada", () => {
    render(
      <MemoryRouter>
        <EmptyDayState isToday={false} dayOffset={1} onSeeToday={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/agenda de amanhã ainda não foi publicada/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ver agenda de hoje/i })).toBeInTheDocument();
  });

  it("ontem vazio é honesto e oferece voltar para hoje", () => {
    render(
      <MemoryRouter>
        <EmptyDayState isToday={false} dayOffset={-1} onSeeToday={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/nenhum jogo registrado ontem/i)).toBeInTheDocument();
  });
});
