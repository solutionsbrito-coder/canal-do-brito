import { describe, it, expect } from "vitest";
import {
  buildChannelBackup,
  backupToMappingRows,
  parseChannelBackup,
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
