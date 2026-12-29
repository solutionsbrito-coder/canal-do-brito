import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AdminSecurity, { FINDINGS, LAST_MANUAL_REVIEW } from "../AdminSecurity";

describe("AdminSecurity — checklist manual honesto (item 12)", () => {
  it("declara a última revisão manual e que não é scan automático/ao vivo", () => {
    render(<AdminSecurity />);
    expect(screen.getAllByText(/última revisão manual: 19\/06\/2026/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Não é um scan automático nem mostra o estado ao vivo/)).toBeInTheDocument();
    expect(screen.getByText(/Nada nesta página é verificado automaticamente/)).toBeInTheDocument();
  });

  it("não apresenta frescura falsa (sem 'status atual', Lovable ou Wiz/Aikido)", () => {
    const { container } = render(<AdminSecurity />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/status atual/i);
    expect(text).not.toMatch(/Lovable|Wiz|Aikido/);
    expect(text).not.toMatch(/atualizado em/);
  });

  it("cada item está datado da revisão manual registada", () => {
    render(<AdminSecurity />);
    expect(
      screen.getAllByText(/registado na revisão manual de 19\/06\/2026/).length,
    ).toBe(FINDINGS.length);
    expect(FINDINGS.every((f) => f.updatedAt === LAST_MANUAL_REVIEW)).toBe(true);
  });
});
