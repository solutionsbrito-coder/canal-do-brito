import type { ChannelMapping, ChannelAlias } from "@/hooks/useChannelMappings";
import { LOGO_REGISTRY, normalizeChannelName } from "@/components/public/channelLogos";

/**
 * Backup (export/import) dos mapeamentos de canais.
 *
 * Formato versionado em JSON. A exportação inclui TODOS os campos do
 * cadastro — inclusive `channel_type` e `primary_color`, que antes ficavam
 * de fora e eram apagados ao restaurar um backup.
 *
 * Compatibilidade: backups antigos (sem tipo/cor) continuam importáveis.
 * Nesse caso as chaves são OMITIDAS do payload de upsert, para o banco
 * preservar os valores atuais em vez de sobrescrever com null. Se pelo
 * menos um item do backup traz o campo, ele entra para todos (null onde
 * ausente), porque o upsert em lote exige as mesmas chaves em todas as
 * linhas.
 */

/* ------------------------------------------------------------------ */
/* Fundo claro (light_chip): a biblioteca não some em silêncio          */
/*                                                                     */
/* Logos da biblioteca como Globo, Combate e RedeTV! têm fundo claro   */
/* por padrão (lightChip no LOGO_REGISTRY). Um mapeamento gravado com  */
/* light_chip=false sobrescreve esse padrão e a logo escura some no    */
/* chip escuro. Isso acontecia sem o dono perceber: o formulário       */
/* nascia com false, o vínculo automático criava o canal com false e   */
/* backup antigo sem o campo importava como false.                     */
/*                                                                     */
/* Regra: false só é gravado quando o dono desliga o interruptor       */
/* explicitamente no formulário (ou quando o backup traz false         */
/* explícito). Sem escolha explícita, vale o padrão da biblioteca.     */
/* ------------------------------------------------------------------ */

/** Fundo claro padrão da logo da biblioteca (false se não houver). */
export function libraryLightChipDefault(logoKey: string | null | undefined): boolean {
  if (!logoKey || logoKey === "none") return false;
  return LOGO_REGISTRY[logoKey]?.lightChip === true;
}

/**
 * Valor de light_chip a gravar ao salvar o formulário.
 * - Interruptor mexido pelo dono (`touched`): vale o que ele escolheu,
 *   nos dois sentidos.
 * - Não mexido + logo da biblioteca com fundo claro (sem upload
 *   personalizado por cima): preserva o fundo claro da biblioteca em vez
 *   de gravar o false padrão do formulário.
 * - Nos demais casos: vale o valor atual do formulário.
 */
export function resolveLightChipOnSave(args: {
  formLightChip: boolean;
  touched: boolean;
  logoKey: string | null | undefined;
  customLogoUrl?: string | null;
}): boolean {
  if (args.touched) return args.formLightChip;
  if (!args.customLogoUrl && libraryLightChipDefault(args.logoKey)) return true;
  return args.formLightChip;
}

export type ChannelBackupShape = {
  version: 1;
  exportedAt: string;
  mappings: Array<Partial<ChannelMapping>>;
  aliases: Array<{ mapping_name_normalized: string; alias: string }>;
};

export function buildChannelBackup(
  mappings: ChannelMapping[],
  aliases: ChannelAlias[],
  exportedAt: string = new Date().toISOString(),
): ChannelBackupShape {
  const byId = new Map<string, ChannelMapping>(mappings.map((m) => [m.id, m]));
  return {
    version: 1,
    exportedAt,
    mappings: mappings.map((m) => ({
      name: m.name,
      name_normalized: m.name_normalized,
      logo_key: m.logo_key,
      short: m.short,
      active: m.active,
      custom_logo_url: m.custom_logo_url,
      light_chip: m.light_chip,
      sort_order: m.sort_order,
      channel_type: m.channel_type ?? null,
      primary_color: m.primary_color ?? null,
    })),
    aliases: aliases
      .map((a) => {
        const m = byId.get(a.mapping_id);
        if (!m) return null;
        return { mapping_name_normalized: m.name_normalized, alias: a.alias };
      })
      .filter((x): x is { mapping_name_normalized: string; alias: string } => !!x),
  };
}

export type ChannelMappingUpsertRow = {
  name: string;
  name_normalized: string;
  logo_key: string;
  short: string | null;
  active: boolean;
  custom_logo_url: string | null;
  /** Ausente = backup antigo sem o campo: o upsert preserva o valor atual. */
  light_chip?: boolean;
  sort_order: number;
  channel_type?: string | null;
  primary_color?: string | null;
};

/** Converte os mapeamentos do backup em linhas de upsert (por name_normalized). */
export function backupToMappingRows(
  backup: Pick<ChannelBackupShape, "mappings">,
): ChannelMappingUpsertRow[] {
  const valid = backup.mappings.filter((m) => m.name && m.name_normalized);
  // Backup antigo não tem tipo/cor em nenhum item: omitir as chaves para
  // não apagar os valores atuais no upsert.
  const hasType = valid.some((m) => "channel_type" in m);
  const hasColor = valid.some((m) => "primary_color" in m);
  // Idem para light_chip: backup sem o campo em nenhum item não pode
  // importar como false e apagar o fundo claro (atual ou da biblioteca).
  const hasLightChip = valid.some((m) => typeof m.light_chip === "boolean");
  return valid.map((m) => {
    const row: ChannelMappingUpsertRow = {
      name: m.name!,
      name_normalized: m.name_normalized!,
      logo_key: m.logo_key ?? "none",
      short: m.short ?? null,
      active: m.active ?? true,
      custom_logo_url: m.custom_logo_url ?? null,
      sort_order: m.sort_order ?? 0,
    };
    if (hasLightChip) {
      // Valor explícito do backup é respeitado (inclusive false: foi uma
      // escolha gravada). Item sem o campo cai no padrão da biblioteca,
      // nunca num false cego.
      row.light_chip =
        typeof m.light_chip === "boolean"
          ? m.light_chip
          : !m.custom_logo_url && libraryLightChipDefault(m.logo_key);
    }
    if (hasType) row.channel_type = m.channel_type ?? null;
    if (hasColor) row.primary_color = m.primary_color ?? null;
    return row;
  });
}

/** Valida o formato do arquivo de backup (lança Error com mensagem clara). */
export function parseChannelBackup(text: string): ChannelBackupShape {
  const parsed = JSON.parse(text);
  if (
    !parsed ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.mappings) ||
    !Array.isArray(parsed.aliases)
  ) {
    throw new Error("Formato inválido — esperado backup version 1");
  }
  // Validação de conteúdo: nada entra sem nome/chave coerentes nem
  // duplicado silencioso dentro do próprio arquivo.
  const seen = new Set<string>();
  for (const [i, m] of parsed.mappings.entries()) {
    if (!m || typeof m.name !== "string" || !m.name.trim() ||
        typeof m.name_normalized !== "string" || !m.name_normalized) {
      throw new Error(`Backup inválido: mapeamento ${i + 1} sem nome ou nome normalizado`);
    }
    if (normalizeChannelName(m.name) !== m.name_normalized) {
      throw new Error(
        `Backup inválido: "${m.name}" tem nome normalizado "${m.name_normalized}" ` +
        `que não corresponde ao nome (esperado "${normalizeChannelName(m.name)}")`,
      );
    }
    if (seen.has(m.name_normalized)) {
      throw new Error(`Backup inválido: canal duplicado no arquivo ("${m.name}")`);
    }
    seen.add(m.name_normalized);
  }
  for (const [i, a] of parsed.aliases.entries()) {
    if (!a || typeof a.mapping_name_normalized !== "string" || !a.mapping_name_normalized ||
        typeof a.alias !== "string" || !a.alias.trim() || !normalizeChannelName(a.alias)) {
      throw new Error(`Backup inválido: apelido ${i + 1} sem canal ou sem texto válido`);
    }
  }
  return parsed as ChannelBackupShape;
}

/* ------------------------------------------------------------------ */
/* Diff de importação (Lote D, item 8)                                 */
/*                                                                     */
/* Antes, importar sobrescrevia mapeamentos de mesmo nome sem mostrar */
/* o que mudava. O diff compara o que SERIA gravado (linhas de        */
/* upsert, já com as regras de backup antigo) com o cadastro atual,   */
/* campo a campo, para o dono confirmar sabendo o efeito. Cancelar    */
/* não toca em nada: a importação só roda após a confirmação.         */
/* ------------------------------------------------------------------ */

export type BackupFieldChange = {
  field: string;
  label: string;
  from: string;
  to: string;
};

export type BackupDiffEntry = {
  name: string;
  nameNormalized: string;
  status: "new" | "changed" | "same";
  changes: BackupFieldChange[];
};

export type ChannelBackupDiff = {
  entries: BackupDiffEntry[];
  summary: {
    newMappings: number;
    changedMappings: number;
    sameMappings: number;
    /** Canais atuais fora do arquivo: a importação não os apaga nem altera. */
    untouchedMappings: number;
    newAliases: number;
    existingAliases: number;
    /** Apelidos cujo canal não está no arquivo: serão ignorados. */
    skippedAliases: number;
  };
  newAliasNames: string[];
};

const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  logo_key: "Logo da biblioteca",
  short: "Abreviação",
  active: "Ativo",
  custom_logo_url: "Logo enviada (URL)",
  light_chip: "Fundo claro",
  sort_order: "Ordem",
  channel_type: "Tipo",
  primary_color: "Cor principal",
};

function displayValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "(vazio)";
  if (typeof value === "boolean") return value ? "sim" : "não";
  const text = String(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

function comparable(field: string, value: unknown): unknown {
  if (field === "active" || field === "light_chip") return value === true;
  if (field === "sort_order") return typeof value === "number" ? value : 0;
  return value ?? null;
}

export function computeChannelBackupDiff(
  backup: ChannelBackupShape,
  currentMappings: readonly ChannelMapping[],
  currentAliases: readonly ChannelAlias[],
): ChannelBackupDiff {
  const rows = backupToMappingRows(backup);
  const currentByNorm = new Map(currentMappings.map((m) => [m.name_normalized, m]));
  const entries: BackupDiffEntry[] = [];
  let newMappings = 0;
  let changedMappings = 0;
  let sameMappings = 0;

  for (const row of rows) {
    const current = currentByNorm.get(row.name_normalized);
    if (!current) {
      newMappings += 1;
      entries.push({ name: row.name, nameNormalized: row.name_normalized, status: "new", changes: [] });
      continue;
    }
    const changes: BackupFieldChange[] = [];
    for (const field of Object.keys(FIELD_LABELS)) {
      // Chave omitida na linha (backup antigo sem o campo) = preserva o
      // valor atual na importação, logo não é mudança.
      if (!(field in row)) continue;
      const to = (row as Record<string, unknown>)[field];
      const from = (current as unknown as Record<string, unknown>)[field];
      if (comparable(field, from) !== comparable(field, to)) {
        changes.push({
          field,
          label: FIELD_LABELS[field],
          from: displayValue(field, from),
          to: displayValue(field, to),
        });
      }
    }
    if (changes.length) changedMappings += 1;
    else sameMappings += 1;
    entries.push({
      name: row.name,
      nameNormalized: row.name_normalized,
      status: changes.length ? "changed" : "same",
      changes,
    });
  }

  const backupNorms = new Set(rows.map((r) => r.name_normalized));
  const existingAliasNorms = new Set(
    currentAliases.map((a) => a.alias_normalized || normalizeChannelName(a.alias)),
  );
  let newAliases = 0;
  let existingAliases = 0;
  let skippedAliases = 0;
  const newAliasNames: string[] = [];
  const countedAliasNorms = new Set<string>();
  for (const a of backup.aliases) {
    const aliasNorm = normalizeChannelName(a.alias);
    if (!aliasNorm || countedAliasNorms.has(aliasNorm)) continue;
    countedAliasNorms.add(aliasNorm);
    if (!backupNorms.has(a.mapping_name_normalized)) {
      skippedAliases += 1;
    } else if (existingAliasNorms.has(aliasNorm)) {
      existingAliases += 1;
    } else {
      newAliases += 1;
      newAliasNames.push(a.alias);
    }
  }

  return {
    entries,
    summary: {
      newMappings,
      changedMappings,
      sameMappings,
      untouchedMappings: currentMappings.filter((m) => !backupNorms.has(m.name_normalized)).length,
      newAliases,
      existingAliases,
      skippedAliases,
    },
    newAliasNames,
  };
}
