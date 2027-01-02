import { describe, it, expect } from "vitest";
import {
  auditRowBelongsToChannel,
  buildChannelHistory,
  formatHistoryDate,
  type ChannelAuditRow,
} from "../channelHistory";

const CH = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";
let seq = 0;

function row(partial: Partial<ChannelAuditRow>): ChannelAuditRow {
  seq += 1;
  return {
    id: `audit-${seq}`,
    action: "update",
    entity: "channel_logo_mappings",
    actor_id: "admin-1",
    created_at: "2027-01-02T03:46:00.000Z",
    payload: { id: CH },
    ...partial,
  };
}

describe("auditRowBelongsToChannel", () => {
  it("mapping pelo id; outro canal não entra", () => {
    expect(auditRowBelongsToChannel(row({}), CH, "Gazeta")).toBe(true);
    expect(
      auditRowBelongsToChannel(row({ payload: { id: OTHER } }), CH, "Gazeta"),
    ).toBe(false);
  });

  it("apelido pelo mapping_id e por movimento (from/to)", () => {
    expect(
      auditRowBelongsToChannel(
        row({ entity: "channel_aliases", action: "create", payload: { id: "a1", mapping_id: CH, alias: "X" } }),
        CH, "Gazeta",
      ),
    ).toBe(true);
    expect(
      auditRowBelongsToChannel(
        row({ entity: "channel_aliases", payload: { id: "a1", changed: { mapping_id: { from: OTHER, to: CH } } } }),
        CH, "Gazeta",
      ),
    ).toBe(true);
    expect(
      auditRowBelongsToChannel(
        row({ entity: "channel_aliases", payload: { id: "a1", changed: { mapping_id: { from: CH, to: OTHER } } } }),
        CH, "Gazeta",
      ),
    ).toBe(true);
    expect(
      auditRowBelongsToChannel(
        row({ entity: "channel_aliases", action: "create", payload: { id: "a1", mapping_id: OTHER, alias: "X" } }),
        CH, "Gazeta",
      ),
    ).toBe(false);
  });

  it("merge liga pelo nome (destino ou origem); outras entidades fora", () => {
    const merge = row({ action: "merge", payload: { source: "Gazeta HD", target: "Gazeta", games_updated: 3 } });
    expect(auditRowBelongsToChannel(merge, CH, "Gazeta")).toBe(true);
    expect(auditRowBelongsToChannel(merge, CH, "Outro")).toBe(false);
    expect(auditRowBelongsToChannel(row({ entity: "daily_games" }), CH, "Gazeta")).toBe(false);
  });
});

describe("buildChannelHistory", () => {
  it("update legível antes→depois, ignorando derivados", () => {
    const { entries } = buildChannelHistory(
      [row({ payload: { id: CH, changed: {
        primary_color: { from: "#111111", to: "#FF5500" },
        name: { from: "Gazeta", to: "TV Gazeta" },
        name_normalized: { from: "gazeta", to: "tvgazeta" },
        channel_type: { from: "outro", to: "tv_aberta" },
        light_chip: { from: false, to: true },
      } } })],
      CH, "TV Gazeta",
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].lines).toContain("cor #111111 → #FF5500");
    expect(entries[0].lines).toContain("nome Gazeta → TV Gazeta");
    expect(entries[0].lines).toContain("tipo Outro → TV aberta");
    expect(entries[0].lines).toContain("fundo claro não → sim");
    expect(entries[0].lines.join(" ")).not.toContain("normalized");
    expect(entries[0].actor).toBe("admin");
  });

  it("create/delete/activate/deactivate e ator sistema", () => {
    const { entries } = buildChannelHistory(
      [
        row({ action: "deactivate", actor_id: null, payload: { id: CH, changed: { active: { from: true, to: false } } } }),
        row({ action: "activate", payload: { id: CH, changed: { active: { from: false, to: true } } } }),
        row({ action: "create", payload: { id: CH, name: "Gazeta" } }),
      ],
      CH, "Gazeta",
    );
    expect(entries.map((e) => e.lines[0])).toEqual([
      "canal desativado",
      "canal ativado",
      "canal criado",
    ]);
    expect(entries[0].actor).toBe("sistema");
  });

  it("apelido adicionado/removido/renomeado/movido", () => {
    const { entries } = buildChannelHistory(
      [
        row({ entity: "channel_aliases", action: "delete", payload: { id: "a1", mapping_id: CH, alias: "Gazeta HD" } }),
        row({ entity: "channel_aliases", payload: { id: "a2", changed: { mapping_id: { from: OTHER, to: CH } } } }),
        row({ entity: "channel_aliases", payload: { id: "a3", changed: { alias: { from: "Gzt", to: "Gazeta SP" } }, } }),
        row({ entity: "channel_aliases", action: "create", payload: { id: "a4", mapping_id: CH, alias: "TV Gazeta" } }),
      ],
      CH, "Gazeta", 20, { aliasNames: { a2: "Movido HD", a3: "Gazeta SP" } },
    );
    expect(entries.map((e) => e.lines[0])).toEqual([
      'apelido "Gazeta HD" removido',
      'apelido "Movido HD" movido para este canal',
      'apelido "Gzt" → "Gazeta SP"',
      'apelido "TV Gazeta" adicionado',
    ]);
  });

  it("reordenação só de sort_order é ocultada e contada", () => {
    const { entries, hiddenReorders } = buildChannelHistory(
      [
        row({ payload: { id: CH, changed: { sort_order: { from: 3, to: 1 } } } }),
        row({ payload: { id: CH, changed: { sort_order: { from: 1, to: 2 }, short: { from: "G", to: "GZ" } } } }),
      ],
      CH, "Gazeta",
    );
    expect(hiddenReorders).toBe(1);
    expect(entries).toHaveLength(1);
    expect(entries[0].lines).toEqual(["abreviação G → GZ"]);
  });

  it("merge agrupa linhas de apelido da mesma transação", () => {
    const t = "2027-01-02T03:46:00.000Z";
    const { entries } = buildChannelHistory(
      [
        row({ entity: "channel_aliases", action: "create", created_at: "2027-01-02T05:00:00.000Z", payload: { id: "a3", mapping_id: CH, alias: "Longe do merge" } }),
        row({ action: "merge", created_at: t, payload: { source: "Gazeta HD", target: "Gazeta", games_updated: 2 } }),
        row({ entity: "channel_aliases", created_at: t, payload: { id: "a1", changed: { mapping_id: { from: OTHER, to: CH } } } }),
        row({ entity: "channel_aliases", action: "create", created_at: t, payload: { id: "a2", mapping_id: CH, alias: "Gazeta HD" } }),
      ],
      CH, "Gazeta",
    );
    expect(entries).toHaveLength(2);
    const merge = entries.find((e) => e.lines[0].startsWith("merge de"));
    expect(merge?.lines[0]).toBe('merge de "Gazeta HD" em "Gazeta" (2 jogo(s) corrigido(s))');
    expect(merge?.lines).toContain("2 apelido(s) movido(s)/removido(s) na mesclagem");
    expect(entries[0].lines[0]).toBe('apelido "Longe do merge" adicionado');
  });

  it("limita às últimas N e logo personalizada vira texto", () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      row({ payload: { id: CH, changed: { custom_logo_url: { from: null, to: `https://x/${i}.png` } } } }),
    );
    const { entries } = buildChannelHistory(rows, CH, "Gazeta");
    expect(entries).toHaveLength(20);
    expect(entries[0].lines).toEqual(["logo personalizada definida"]);
  });

  it("sem registros → vazio", () => {
    expect(buildChannelHistory([], CH, "Gazeta")).toEqual({ entries: [], hiddenReorders: 0 });
  });
});

describe("formatHistoryDate", () => {
  it("converte para America/Sao_Paulo", () => {
    // 03:46 UTC = 00:46 em São Paulo (UTC-3)
    expect(formatHistoryDate("2027-01-02T03:46:00.000Z")).toContain("00:46");
    expect(formatHistoryDate("invalida")).toBe("invalida");
  });
});
