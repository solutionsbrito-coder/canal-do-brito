import { describe, it, expect } from "vitest";
import {
  buildChannelBackup,
  backupToMappingRows,
  parseChannelBackup,
  computeChannelBackupDiff,
  libraryLightChipDefault,
  resolveLightChipOnSave,
} from "../channelBackup";
import type { ChannelMapping, ChannelAlias } from "@/hooks/useChannelMappings";

const mapping = (over: Partial<ChannelMapping> = {}): ChannelMapping => ({
  id: "id-espn",
  name: "ESPN",
  name_normalized: "espn",
  logo_key: "espn",
  short: null,
  active: true,
  custom_logo_url: null,
  light_chip: false,
  sort_order: 3,
  channel_type: "tv_fechada",
  primary_color: "#e10600",
  ...over,
});

const alias: ChannelAlias = {
  id: "a1",
  mapping_id: "id-espn",
  alias: "ESPN Brasil",
  alias_normalized: "espnbrasil",
};

describe("backup de canais (round-trip)", () => {
  it("exporta tipo e cor, e a importação os restaura", () => {
    const backup = buildChannelBackup([mapping()], [alias], "2026-12-29T00:00:00Z");
    expect(backup.mappings[0].channel_type).toBe("tv_fechada");
    expect(backup.mappings[0].primary_color).toBe("#e10600");
    expect(backup.aliases).toEqual([
      { mapping_name_normalized: "espn", alias: "ESPN Brasil" },
    ]);

    const rows = backupToMappingRows(backup);
    expect(rows[0]).toMatchObject({
      name: "ESPN",
      channel_type: "tv_fechada",
      primary_color: "#e10600",
      sort_order: 3,
    });
  });

  it("backup antigo (sem tipo/cor) importa sem apagar os valores atuais", () => {
    const old = parseChannelBackup(
      JSON.stringify({
        version: 1,
        exportedAt: "2026-01-01T00:00:00Z",
        mappings: [
          {
            name: "ESPN",
            name_normalized: "espn",
            logo_key: "espn",
            short: null,
            active: true,
            custom_logo_url: null,
            light_chip: false,
            sort_order: 3,
          },
        ],
        aliases: [],
      }),
    );
    const rows = backupToMappingRows(old);
    // Chaves omitidas: o upsert não sobrescreve tipo/cor existentes.
    expect("channel_type" in rows[0]).toBe(false);
    expect("primary_color" in rows[0]).toBe(false);
    expect(rows[0].name).toBe("ESPN");
  });

  it("backup novo com item sem cor grava null só naquele item", () => {
    const rows = backupToMappingRows({
      mappings: [
        { name: "ESPN", name_normalized: "espn", channel_type: "tv_fechada", primary_color: "#e10600" },
        { name: "Globo", name_normalized: "globo", channel_type: "tv_aberta" },
      ],
    });
    expect(rows[0].primary_color).toBe("#e10600");
    expect(rows[1].primary_color).toBeNull();
    expect(rows[1].channel_type).toBe("tv_aberta");
  });

  it("rejeita formato inválido", () => {
    expect(() => parseChannelBackup('{"version":2}')).toThrow(/version 1/);
  });
});

describe("fundo claro (light_chip) não apaga a biblioteca", () => {
  it("padrão da biblioteca: Globo/Combate/RedeTV! claros, demais não", () => {
    expect(libraryLightChipDefault("globo")).toBe(true);
    expect(libraryLightChipDefault("combate")).toBe(true);
    expect(libraryLightChipDefault("redetv")).toBe(true);
    expect(libraryLightChipDefault("espn")).toBe(false);
    expect(libraryLightChipDefault("none")).toBe(false);
    expect(libraryLightChipDefault(null)).toBe(false);
    expect(libraryLightChipDefault("chave-inexistente")).toBe(false);
  });

  it("salvar sem mexer no interruptor preserva o fundo claro da biblioteca", () => {
    // Formulário nasce com false; escolher a logo da Globo e salvar sem
    // tocar no interruptor NÃO pode gravar false.
    expect(
      resolveLightChipOnSave({ formLightChip: false, touched: false, logoKey: "globo" }),
    ).toBe(true);
    // Editar mapeamento antigo já gravado com false também preserva.
    expect(
      resolveLightChipOnSave({ formLightChip: false, touched: false, logoKey: "combate" }),
    ).toBe(true);
  });

  it("escolha explícita do dono vale nos dois sentidos", () => {
    expect(
      resolveLightChipOnSave({ formLightChip: false, touched: true, logoKey: "globo" }),
    ).toBe(false);
    expect(
      resolveLightChipOnSave({ formLightChip: true, touched: true, logoKey: "espn" }),
    ).toBe(true);
  });

  it("sem mexer: logo sem fundo claro e upload personalizado mantêm o formulário", () => {
    expect(
      resolveLightChipOnSave({ formLightChip: false, touched: false, logoKey: "espn" }),
    ).toBe(false);
    expect(
      resolveLightChipOnSave({
        formLightChip: false,
        touched: false,
        logoKey: "globo",
        customLogoUrl: "https://example.com/logo.png",
      }),
    ).toBe(false);
    expect(
      resolveLightChipOnSave({
        formLightChip: true,
        touched: false,
        logoKey: "none",
        customLogoUrl: "https://example.com/logo.png",
      }),
    ).toBe(true);
  });

  it("backup antigo sem light_chip em nenhum item omite a chave (preserva o atual)", () => {
    const rows = backupToMappingRows({
      mappings: [
        { name: "Globo", name_normalized: "globo", logo_key: "globo" },
        { name: "ESPN", name_normalized: "espn", logo_key: "espn" },
      ],
    });
    expect("light_chip" in rows[0]).toBe(false);
    expect("light_chip" in rows[1]).toBe(false);
  });

  it("item sem light_chip em backup misto cai no padrão da biblioteca, não em false cego", () => {
    const rows = backupToMappingRows({
      mappings: [
        { name: "ESPN", name_normalized: "espn", logo_key: "espn", light_chip: true },
        { name: "Globo", name_normalized: "globo", logo_key: "globo" },
        { name: "SporTV", name_normalized: "sportv", logo_key: "sportv" },
      ],
    });
    expect(rows[0].light_chip).toBe(true);
    expect(rows[1].light_chip).toBe(true);
    expect(rows[2].light_chip).toBe(false);
  });

  it("light_chip explícito do backup é respeitado, inclusive false", () => {
    const rows = backupToMappingRows({
      mappings: [
        { name: "Globo", name_normalized: "globo", logo_key: "globo", light_chip: false },
      ],
    });
    expect(rows[0].light_chip).toBe(false);
  });
});

describe("diff de importação (novos/alterados/iguais antes de aplicar)", () => {
  const globo = mapping({
    id: "id-globo",
    name: "Globo",
    name_normalized: "globo",
    logo_key: "globo",
    sort_order: 1,
    channel_type: "tv_aberta",
    primary_color: null,
    light_chip: true,
  });
  const sbt = mapping({ id: "id-sbt", name: "SBT", name_normalized: "sbt", logo_key: "sbt" });

  it("classifica novo/alterado/igual e detalha campo a campo", () => {
    const backup = buildChannelBackup(
      [
        mapping({ logo_key: "none", active: false }), // ESPN alterado
        globo, // igual
        mapping({ id: "id-novo", name: "Canal Novo", name_normalized: "canalnovo" }),
      ],
      [
        alias, // já existe
        { id: "a2", mapping_id: "id-espn", alias: "ESPN HD", alias_normalized: "espnhd" },
      ],
      "2026-12-29T00:00:00Z",
    );
    backup.aliases.push({ mapping_name_normalized: "fora-do-arquivo", alias: "Órfão" });

    const diff = computeChannelBackupDiff(backup, [mapping(), globo, sbt], [alias]);
    expect(diff.summary).toEqual({
      newMappings: 1,
      changedMappings: 1,
      sameMappings: 1,
      untouchedMappings: 1, // SBT fora do arquivo: importar não apaga
      newAliases: 1,
      existingAliases: 1,
      skippedAliases: 1,
    });
    const espn = diff.entries.find((e) => e.nameNormalized === "espn")!;
    expect(espn.status).toBe("changed");
    expect(espn.changes.map((c) => c.field)).toEqual(
      expect.arrayContaining(["logo_key", "active"]),
    );
    expect(espn.changes.find((c) => c.field === "active")).toMatchObject({
      label: "Ativo",
      from: "sim",
      to: "não",
    });
    expect(diff.newAliasNames).toEqual(["ESPN HD"]);
  });

  it("backup antigo sem tipo/cor/fundo claro não conta como alteração (preserva o atual)", () => {
    const old = parseChannelBackup(
      JSON.stringify({
        version: 1,
        exportedAt: "2026-01-01T00:00:00Z",
        mappings: [
          {
            name: "Globo",
            name_normalized: "globo",
            logo_key: "globo",
            short: null,
            active: true,
            custom_logo_url: null,
            sort_order: 1,
          },
        ],
        aliases: [],
      }),
    );
    const diff = computeChannelBackupDiff(old, [globo], []);
    expect(diff.summary.changedMappings).toBe(0);
    expect(diff.summary.sameMappings).toBe(1);
  });

  it("arquivo igual ao cadastro: nada a aplicar", () => {
    const backup = buildChannelBackup([mapping(), globo], [alias]);
    const diff = computeChannelBackupDiff(backup, [mapping(), globo], [alias]);
    expect(diff.summary.newMappings).toBe(0);
    expect(diff.summary.changedMappings).toBe(0);
    expect(diff.summary.newAliases).toBe(0);
    expect(diff.summary.sameMappings).toBe(2);
  });

  it("validação rejeita duplicado e nome normalizado incoerente", () => {
    const dup = JSON.stringify({
      version: 1,
      exportedAt: "2026-01-01T00:00:00Z",
      mappings: [
        { name: "ESPN", name_normalized: "espn" },
        { name: "ESPN", name_normalized: "espn" },
      ],
      aliases: [],
    });
    expect(() => parseChannelBackup(dup)).toThrow(/duplicado/);

    const incoherent = JSON.stringify({
      version: 1,
      exportedAt: "2026-01-01T00:00:00Z",
      mappings: [{ name: "ESPN 2", name_normalized: "espn" }],
      aliases: [],
    });
    expect(() => parseChannelBackup(incoherent)).toThrow(/não corresponde/);
  });
});
