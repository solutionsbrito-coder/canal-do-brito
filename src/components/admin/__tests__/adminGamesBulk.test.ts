import { describe, it, expect, vi } from "vitest";
import {
  applyChannelSuggestion,
  buildBulkActiveUpdates,
  buildBulkChannelUpdates,
  buildChannelSuggestions,
  bulkChannelResult,
  currentChannelToken,
  runBulkUpdates,
} from "../adminGamesBulk";
import type { ChannelMapping } from "@/hooks/useChannelMappings";

const mapping = (name: string): ChannelMapping =>
  ({ id: name, name, name_normalized: name.toLowerCase().replace(/[^a-z0-9]/g, ""), logo_key: "x", short: null, active: true }) as ChannelMapping;

describe("bulk canal — adicionar vs substituir", () => {
  it("adicionar mantém os atuais e não duplica (caixa/acento/espaço)", () => {
    expect(bulkChannelResult(["Globo", "SporTV"], ["sportv", "Premiere"], "add")).toEqual([
      "Globo",
      "SporTV",
      "Premiere",
    ]);
  });

  it("substituir apaga os atuais", () => {
    expect(bulkChannelResult(["Globo", "SporTV"], ["ESPN 4"], "replace")).toEqual(["ESPN 4"]);
  });

  it("só gera update para quem realmente muda", () => {
    const games = [
      { id: "a", channels: ["SporTV"] },
      { id: "b", channels: ["Globo"] },
      { id: "c", channels: [] },
    ];
    expect(buildBulkChannelUpdates(games, ["SporTV"], "add")).toEqual([
      { id: "b", updates: { channels: ["Globo", "SporTV"] } },
      { id: "c", updates: { channels: ["SporTV"] } },
    ]);
    expect(buildBulkChannelUpdates(games, [], "add")).toEqual([]);
  });
});

describe("bulk ativar/desativar", () => {
  it("só quem está no estado oposto entra", () => {
    const games = [
      { id: "a", active: true },
      { id: "b", active: false },
    ];
    expect(buildBulkActiveUpdates(games, true)).toEqual([{ id: "b", updates: { active: true } }]);
    expect(buildBulkActiveUpdates(games, false)).toEqual([{ id: "a", updates: { active: false } }]);
  });

  it("falha parcial é reportada por id, nunca engolida", async () => {
    const apply = vi.fn(async (u: { id: string }) => {
      if (u.id === "b") throw new Error("rls negou");
    });
    const result = await runBulkUpdates(
      [
        { id: "a", updates: { active: true } },
        { id: "b", updates: { active: true } },
        { id: "c", updates: { active: true } },
      ],
      apply,
    );
    expect(result.okIds).toEqual(["a", "c"]);
    expect(result.failed).toEqual([{ id: "b", message: "rls negou" }]);
  });
});

describe("autocomplete de canais (oficiais + aliases)", () => {
  const mappings = new Map<string, ChannelMapping>([
    ["sportv", mapping("SporTV")],
    ["sportv2", mapping("SporTV 2")],
    ["premierefc", mapping("Premiere")], // alias -> Premiere
    ["premiere", mapping("Premiere")],
    ["espn4", mapping("ESPN 4")],
    ["cazetv", mapping("CazéTV")],
  ]);

  it("busca normalizada sugere o nome oficial", () => {
    expect(buildChannelSuggestions(mappings, "spor").map((s) => s.name)).toEqual([
      "SporTV",
      "SporTV 2",
    ]);
    expect(buildChannelSuggestions(mappings, "caze").map((s) => s.name)).toEqual(["CazéTV"]);
  });

  it("alias casa e entra o nome oficial, com o alias indicado", () => {
    const [s] = buildChannelSuggestions(mappings, "premierefc");
    expect(s.name).toBe("Premiere");
    expect(s.matchedAlias).toBe("premierefc");
  });

  it("canal já escolhido sai das sugestões; sem cadastro, sem sugestão", () => {
    expect(buildChannelSuggestions(mappings, "spor", ["SporTV"]).map((s) => s.name)).toEqual([
      "SporTV 2",
    ]);
    expect(buildChannelSuggestions(null, "spor")).toEqual([]);
    expect(buildChannelSuggestions(mappings, "zzz")).toEqual([]);
  });

  it("token atual é o último da lista; escolher substitui só ele", () => {
    expect(currentChannelToken("Globo, spo")).toEqual({ token: "spo", prefix: "Globo," });
    expect(applyChannelSuggestion("Globo, spo", "SporTV")).toBe("Globo, SporTV, ");
    expect(applyChannelSuggestion("spo", "SporTV")).toBe("SporTV, ");
  });
});
