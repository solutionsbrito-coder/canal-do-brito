// E6 — Histórico de alterações de um canal, a partir de audit_logs.
//
// channel_logo_mappings já era auditado (trigger do baseline);
// channel_aliases passou a ser em 02/01/2027 (migration 0004).
// Formatos de payload (log_content_change):
//   create/delete: linha inteira ({ id, name, ... } / { id, mapping_id, alias })
//   update/activate/deactivate: { id, changed: { campo: { from, to } } }
//   merge (manual): { source, target, games_updated } — sem ids, liga pelo nome.
//
// Lógica pura e testável; a UI (ChannelHistorySection) só busca e exibe.

export type ChannelAuditRow = {
  id: string;
  action: string;
  entity: string;
  actor_id: string | null;
  created_at: string;
  payload: Record<string, unknown> | null;
};

export type ChannelHistoryEntry = {
  id: string;
  createdAt: string;
  /** "admin" quando há ator registrado; "sistema" quando nulo. */
  actor: "admin" | "sistema";
  lines: string[];
};

export type ChannelHistoryResult = {
  entries: ChannelHistoryEntry[];
  /** Updates só de sort_order (reordenação) ocultados da lista. */
  hiddenReorders: number;
};

const CHANNEL_TYPE_LABELS: Record<string, string> = {
  tv_aberta: "TV aberta",
  tv_fechada: "TV fechada",
  streaming: "Streaming",
  youtube: "YouTube",
  ppv: "Pay-per-view",
  outro: "Outro",
};

const FIELD_LABELS: Record<string, string> = {
  name: "nome",
  logo_key: "logo",
  custom_logo_url: "logo personalizada",
  primary_color: "cor",
  channel_type: "tipo",
  short: "abreviação",
  active: "ativo",
  light_chip: "fundo claro",
};

// Campos derivados/ruído que não viram linha legível.
const IGNORED_FIELDS = new Set(["name_normalized", "alias_normalized", "updated_at", "created_at"]);

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function changedOf(row: ChannelAuditRow): Record<string, { from: unknown; to: unknown }> {
  const changed = asRecord(asRecord(row.payload).changed);
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const [field, v] of Object.entries(changed)) {
    const c = asRecord(v);
    out[field] = { from: c.from, to: c.to };
  }
  return out;
}

/** O registro de auditoria pertence a este canal? */
export type ChannelHistoryOptions = {
  /**
   * Apelidos atuais do canal (id -> nome). Update de apelido (renomear)
   * grava só { id, changed } sem mapping_id; sem esta lista ele não
   * ligaria ao canal.
   */
  aliasNames?: Record<string, string>;
};

export function auditRowBelongsToChannel(
  row: ChannelAuditRow,
  channelId: string,
  channelName: string,
  options: ChannelHistoryOptions = {},
): boolean {
  const p = asRecord(row.payload);
  if (row.entity === "channel_logo_mappings") {
    if (p.id === channelId) return true;
    // merge não grava ids: liga pelo nome do destino (ou da origem).
    if (row.action === "merge" && (p.target === channelName || p.source === channelName)) {
      return true;
    }
    return false;
  }
  if (row.entity === "channel_aliases") {
    if (p.mapping_id === channelId) return true;
    const changed = changedOf(row);
    const move = changed.mapping_id;
    if (move && (move.to === channelId || move.from === channelId)) return true;
    if (typeof p.id === "string" && options.aliasNames && p.id in options.aliasNames) {
      return true;
    }
    return false;
  }
  return false;
}

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (field === "channel_type") return CHANNEL_TYPE_LABELS[String(value)] ?? String(value);
  if (field === "logo_key") return value === "none" ? "sem logo" : String(value);
  if (field === "custom_logo_url") return "personalizada";
  return String(value);
}

function changedLines(row: ChannelAuditRow): string[] {
  const lines: string[] = [];
  for (const [field, { from, to }] of Object.entries(changedOf(row))) {
    if (IGNORED_FIELDS.has(field) || field === "sort_order" || field === "mapping_id") continue;
    const label = FIELD_LABELS[field] ?? field;
    if (field === "custom_logo_url") {
      lines.push(to ? "logo personalizada definida" : "logo personalizada removida");
      continue;
    }
    lines.push(`${label} ${formatValue(field, from)} → ${formatValue(field, to)}`);
  }
  return lines;
}

function isReorderOnly(row: ChannelAuditRow): boolean {
  if (row.entity !== "channel_logo_mappings") return false;
  if (row.action !== "update") return false;
  const fields = Object.keys(changedOf(row)).filter((f) => !IGNORED_FIELDS.has(f));
  return fields.length > 0 && fields.every((f) => f === "sort_order");
}

function entryLines(row: ChannelAuditRow, channelId: string, options: ChannelHistoryOptions): string[] {
  const p = asRecord(row.payload);
  if (row.entity === "channel_aliases") {
    const alias = typeof p.alias === "string" ? p.alias : (typeof p.id === "string" ? options.aliasNames?.[p.id] ?? null : null);
    if (row.action === "create") return [`apelido "${alias ?? "?"}" adicionado`];
    if (row.action === "delete") return [`apelido "${alias ?? "?"}" removido`];
    // update: renomear ou mover entre canais
    const changed = changedOf(row);
    const lines: string[] = [];
    if (changed.alias) {
      lines.push(`apelido "${String(changed.alias.from ?? "?")}" → "${String(changed.alias.to ?? "?")}"`);
    }
    if (changed.mapping_id) {
      const name = alias ?? (changed.alias ? String(changed.alias.to ?? "?") : "?");
      lines.push(
        changed.mapping_id.to === channelId
          ? `apelido "${name}" movido para este canal`
          : `apelido "${name}" movido para outro canal`,
      );
    }
    return lines.length ? lines : ["apelido alterado"];
  }

  // channel_logo_mappings
  switch (row.action) {
    case "create":
      return ["canal criado"];
    case "delete":
      return ["canal removido"];
    case "activate":
      return ["canal ativado", ...changedLines(row).filter((l) => !l.startsWith("ativo "))];
    case "deactivate":
      return ["canal desativado", ...changedLines(row).filter((l) => !l.startsWith("ativo "))];
    case "merge": {
      const games = typeof p.games_updated === "number" ? p.games_updated : null;
      const base = `merge de "${String(p.source ?? "?")}" em "${String(p.target ?? "?")}"`;
      return [games !== null && games > 0 ? `${base} (${games} jogo(s) corrigido(s))` : base];
    }
    default: {
      const lines = changedLines(row);
      return lines.length ? lines : ["canal alterado"];
    }
  }
}

/**
 * Monta o histórico legível do canal a partir das linhas de audit_logs
 * (esperadas da mais nova para a mais antiga). Reordenações são ocultadas
 * e contadas; linhas de apelido geradas por um merge (mesma transação,
 * segundos de distância) são agrupadas sob a linha do merge.
 */
export function buildChannelHistory(
  rows: ChannelAuditRow[],
  channelId: string,
  channelName: string,
  limit = 20,
  options: ChannelHistoryOptions = {},
): ChannelHistoryResult {
  const mine = rows.filter((r) => auditRowBelongsToChannel(r, channelId, channelName, options));
  const merges = mine.filter((r) => r.action === "merge");
  const mergeTimes = merges.map((r) => new Date(r.created_at).getTime());
  const nearMerge = (row: ChannelAuditRow) => {
    const t = new Date(row.created_at).getTime();
    return mergeTimes.some((mt) => Math.abs(t - mt) <= 5_000);
  };

  let hiddenReorders = 0;
  const foldedAliasCount = new Map<string, number>();
  const entries: ChannelHistoryEntry[] = [];

  for (const row of mine) {
    if (isReorderOnly(row)) {
      hiddenReorders += 1;
      continue;
    }
    if (row.entity === "channel_aliases" && merges.length > 0 && nearMerge(row)) {
      // Agrupa sob o merge mais próximo no tempo.
      const t = new Date(row.created_at).getTime();
      const merge = merges.reduce((best, m) =>
        Math.abs(new Date(m.created_at).getTime() - t) <
        Math.abs(new Date(best.created_at).getTime() - t)
          ? m
          : best,
      );
      foldedAliasCount.set(merge.id, (foldedAliasCount.get(merge.id) ?? 0) + 1);
      continue;
    }
    entries.push({
      id: row.id,
      createdAt: row.created_at,
      actor: row.actor_id ? "admin" : "sistema",
      lines: entryLines(row, channelId, options),
    });
  }

  for (const entry of entries) {
    const folded = foldedAliasCount.get(entry.id);
    if (folded) {
      entry.lines.push(`${folded} apelido(s) movido(s)/removido(s) na mesclagem`);
    }
  }

  return { entries: entries.slice(0, limit), hiddenReorders };
}

/** Data/hora curta em America/Sao_Paulo: "02/01 00:46". */
export function formatHistoryDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
