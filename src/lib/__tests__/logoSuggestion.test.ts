import { describe, it, expect } from "vitest";
import { suggestLibraryLogos } from "../logoSuggestion";
import { sortChannelFilterOptions } from "../channelFilterOptions";

describe("suggestLibraryLogos", () => {
  it("sugere a logo exata pelo nome", () => {
    const s = suggestLibraryLogos("ESPN");
    expect(s[0]?.key).toBe("espn");
  });

  it("sugere variante numerada (ESPN 2 -> ESPN)", () => {
    const s = suggestLibraryLogos("ESPN 2");
    expect(s.map((x) => x.key)).toContain("espn");
  });

  it("sugere pelo rótulo com acento (Cazé TV)", () => {
    const s = suggestLibraryLogos("CazeTV");
    expect(s[0]?.key).toBe("cazetv");
  });

  it("nome sem relação não sugere nada", () => {
    expect(suggestLibraryLogos("Canal Inventado XYZ")).toEqual([]);
  });

  it("nome curto demais não sugere", () => {
    expect(suggestLibraryLogos("TV")).toEqual([]);
  });
});

describe("sortChannelFilterOptions (fileira pública)", () => {
  it("mais jogos primeiro; empate pela ordem manual do admin", () => {
    const out = sortChannelFilterOptions([
      { key: "a", name: "Alfa", count: 5, sortOrder: 9 },
      { key: "b", name: "Beta", count: 5, sortOrder: 1 },
      { key: "c", name: "Gama", count: 8, sortOrder: 50 },
      { key: "d", name: "Delta", count: 5 }, // sem cadastro: fim do empate
    ]);
    expect(out.map((o) => o.key)).toEqual(["c", "b", "a", "d"]);
  });

  it("empate total cai no nome e respeita o limite", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      key: `k${i}`,
      name: `Canal ${String(i).padStart(2, "0")}`,
      count: 1,
    }));
    const out = sortChannelFilterOptions(many);
    expect(out).toHaveLength(14);
    expect(out[0].name).toBe("Canal 00");
  });
});
