import { describe, it, expect } from "vitest";
import {
  applyAdminProgramacaoParams,
  isValidProgrammingDate,
  parseAdminProgramacaoParams,
} from "../adminProgramacaoUrl";

describe("URL da Programação (?date=&q=)", () => {
  it("lê date e q da URL (deep-link)", () => {
    const state = parseAdminProgramacaoParams(
      new URLSearchParams("date=2026-12-30&q=flamengo"),
      "2026-12-29",
    );
    expect(state).toEqual({ date: "2026-12-30", q: "flamengo" });
  });

  it("sem params usa a data de fallback e busca vazia", () => {
    expect(parseAdminProgramacaoParams(new URLSearchParams(""), "2026-12-29")).toEqual({
      date: "2026-12-29",
      q: "",
    });
  });

  it("data inválida na URL não quebra: volta ao fallback", () => {
    for (const bad of ["2026-02-30", "30/12/2026", "amanha", "2026-13-01"]) {
      expect(isValidProgrammingDate(bad)).toBe(false);
      expect(
        parseAdminProgramacaoParams(new URLSearchParams(`date=${bad}`), "2026-12-29").date,
      ).toBe("2026-12-29");
    }
    expect(isValidProgrammingDate("2026-12-30")).toBe(true);
  });

  it("serializa preservando tab e outros params", () => {
    const next = applyAdminProgramacaoParams(new URLSearchParams("tab=categories"), {
      date: "2026-12-30",
      q: "flamengo",
    });
    expect(next.get("tab")).toBe("categories");
    expect(next.get("date")).toBe("2026-12-30");
    expect(next.get("q")).toBe("flamengo");
  });

  it("mudar só a data mantém a busca; limpar a busca remove o q", () => {
    const start = new URLSearchParams("date=2026-12-29&q=fla");
    const moved = applyAdminProgramacaoParams(start, { date: "2026-12-30" });
    expect(moved.toString()).toContain("date=2026-12-30");
    expect(moved.get("q")).toBe("fla");
    const cleared = applyAdminProgramacaoParams(moved, { q: "" });
    expect(cleared.get("q")).toBeNull();
    expect(cleared.get("date")).toBe("2026-12-30");
  });

  it("date inválida não entra na URL", () => {
    const next = applyAdminProgramacaoParams(new URLSearchParams("date=2026-12-29"), {
      date: "lixo",
    });
    expect(next.get("date")).toBe("2026-12-29");
  });
});
