import { describe, it, expect } from "vitest";
import { planRenameAlias, detectAliasProblems } from "../channelAliases";
import type { ChannelAlias, ChannelMapping } from "@/hooks/useChannelMappings";

const mapping = (over: Partial<ChannelMapping> = {}): ChannelMapping => ({
  id: "m1",
  name: "ESPN 2",
  name_normalized: "espn2",
  logo_key: "espn",
  short: null,
  active: true,
  ...over,
});

const alias = (over: Partial<ChannelAlias> = {}): ChannelAlias => ({
  id: "a1",
  mapping_id: "m1",
  alias: "ESPN2",
  alias_normalized: "espn2",
  ...over,
});

describe("planRenameAlias (renomear cria alias do nome antigo)", () => {
  it("renomeação de verdade cria apelido com o nome antigo", () => {
    expect(
      planRenameAlias({ previousName: "Canal Antigo", previousNormalized: "canalantigo", nextName: "Canal Novo" }),
    ).toEqual({ action: "create-alias", alias: "Canal Antigo", aliasNormalized: "canalantigo" });
  });

  it("só grafia (caixa/espaço/acento) não precisa de apelido: a chave é a mesma", () => {
    expect(
      planRenameAlias({ previousName: "ESPN 2", previousNormalized: "espn2", nextName: "espn2" }),
    ).toEqual({ action: "none", reason: "same-normalized" });
    expect(
      planRenameAlias({ previousName: "CazéTV", previousNormalized: "cazetv", nextName: "Caze TV" }),
    ).toEqual({ action: "none", reason: "same-normalized" });
  });

  it("nome antigo já é apelido: não duplica", () => {
    expect(
      planRenameAlias({
        previousName: "Canal Antigo",
        previousNormalized: "canalantigo",
        nextName: "Canal Novo",
        existingAliasNormalized: ["canalantigo"],
      }),
    ).toEqual({ action: "none", reason: "already-alias" });
  });

  it("cadastro novo (sem anterior) não cria apelido", () => {
    expect(planRenameAlias({ nextName: "Canal Novo" })).toEqual({
      action: "none",
      reason: "no-previous",
    });
  });
});

describe("detectAliasProblems (higiene de apelidos)", () => {
  const mappings = [
    mapping({ id: "m1", name: "ESPN 2", name_normalized: "espn2" }),
    mapping({ id: "m2", name: "Globo", name_normalized: "globo" }),
    mapping({ id: "m3", name: "Canal Morto", name_normalized: "canalmorto", active: false }),
  ];

  it("detecta duplicado, igual a outro nome, redundante, órfão e inativo", () => {
    const problems = detectAliasProblems(mappings, [
      alias({ id: "dup1", mapping_id: "m1", alias: "PFC", alias_normalized: "pfc" }),
      alias({ id: "dup2", mapping_id: "m2", alias: "pfc", alias_normalized: "pfc" }),
      alias({ id: "clash", mapping_id: "m1", alias: "Globo", alias_normalized: "globo" }),
      alias({ id: "own", mapping_id: "m1", alias: "ESPN2", alias_normalized: "espn2" }),
      alias({ id: "ghost", mapping_id: "sumiu", alias: "Fantasma", alias_normalized: "fantasma" }),
      alias({ id: "dead", mapping_id: "m3", alias: "Morto HD", alias_normalized: "mortohd" }),
      alias({ id: "ok", mapping_id: "m1", alias: "ESPN Dois", alias_normalized: "espndois" }),
    ]);
    const kindsById = new Map(problems.map((p) => [p.alias.id, p.kinds]));
    expect(kindsById.get("dup1")).toContain("duplicate");
    expect(kindsById.get("dup2")).toContain("duplicate");
    expect(kindsById.get("clash")).toEqual(["equals-other-name"]);
    expect(kindsById.get("own")).toEqual(["equals-own-name"]);
    expect(kindsById.get("ghost")).toEqual(["orphan-missing"]);
    expect(kindsById.get("dead")).toEqual(["orphan-inactive"]);
    expect(kindsById.has("ok")).toBe(false);
    expect(problems).toHaveLength(6);
    // Mais grave primeiro: apelido que nunca resolve (nome de outro canal).
    expect(problems[0].alias.id).toBe("clash");
  });

  it("cadastro limpo não gera problema", () => {
    expect(
      detectAliasProblems(mappings, [
        alias({ id: "ok", mapping_id: "m2", alias: "Globo SP", alias_normalized: "globosp" }),
      ]),
    ).toEqual([]);
  });
});
