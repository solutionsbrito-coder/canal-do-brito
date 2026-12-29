import { describe, it, expect } from "vitest";
import { expandTeamNickname, matchesTeamNickname } from "../teamNicknames";

describe("apelidos de times na busca", () => {
  it("apelido inequívoco acha o clube", () => {
    expect(matchesTeamNickname("Mengão", "Flamengo", "Palmeiras")).toBe(true);
    expect(matchesTeamNickname("verdao", "Santos", "Palmeiras")).toBe(true);
    expect(matchesTeamNickname("Timão", "Corinthians", "São Paulo")).toBe(true);
    expect(matchesTeamNickname("galo", "Atlético-MG", "Cruzeiro")).toBe(true);
    expect(matchesTeamNickname("peixe", "Santos", "Bahia")).toBe(true);
  });

  it("apelido ambíguo expande para todos os plausíveis", () => {
    expect(expandTeamNickname("tricolor")).toContain("sao paulo");
    expect(expandTeamNickname("tricolor")).toContain("fluminense");
    expect(matchesTeamNickname("tricolor", "Grêmio", "Internacional")).toBe(true);
    expect(matchesTeamNickname("leão", "Fortaleza", "Ceará")).toBe(true);
    expect(matchesTeamNickname("leão", "Sport", "Náutico")).toBe(true);
  });

  it("consulta comum não expande nem força vínculo", () => {
    expect(expandTeamNickname("brasileirao")).toEqual([]);
    expect(matchesTeamNickname("mengao", "Palmeiras", "Santos")).toBe(false);
    expect(matchesTeamNickname("", "Flamengo", null)).toBe(false);
  });

  it("apelido como primeira palavra também funciona", () => {
    expect(matchesTeamNickname("mengão hoje", "Flamengo", "Vasco")).toBe(true);
  });
});
