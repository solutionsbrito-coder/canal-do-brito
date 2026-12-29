import { normalizeChannelName } from "@/components/public/channelLogos";
import type { ChannelAlias, ChannelMapping } from "@/hooks/useChannelMappings";

/**
 * Apelidos de canais: plano de renomeação (item 7) e higiene (item 9)
 * do Lote D. Funções puras — quem grava é o admin, com confirmação.
 */

/* ------------------------------------------------------------------ */
/* Renomear cria alias do nome antigo                                  */
/*                                                                     */
/* Jogos já publicados guardam o nome do canal como texto. Renomear   */
/* o cadastro sem manter o nome antigo como apelido quebrava o        */
/* histórico: o nome antigo deixava de resolver para a logo.          */
/* ------------------------------------------------------------------ */

export type RenameAliasPlan =
  | { action: "create-alias"; alias: string; aliasNormalized: string }
  | { action: "none"; reason: "no-previous" | "same-normalized" | "already-alias" };

export function planRenameAlias(args: {
  previousName?: string | null;
  previousNormalized?: string | null;
  nextName: string;
  /** alias_normalized já cadastrados neste canal. */
  existingAliasNormalized?: Iterable<string>;
}): RenameAliasPlan {
  const previousName = (args.previousName ?? "").trim();
  const previousNormalized =
    args.previousNormalized || (previousName ? normalizeChannelName(previousName) : "");
  if (!previousName || !previousNormalized) return { action: "none", reason: "no-previous" };

  const nextNormalized = normalizeChannelName(args.nextName);
  // Só mudou a grafia (caixa/acento/espaço): a chave é a mesma e o
  // histórico continua resolvendo sem apelido novo.
  if (nextNormalized === previousNormalized) return { action: "none", reason: "same-normalized" };

  const existing = new Set(args.existingAliasNormalized ?? []);
  if (existing.has(previousNormalized)) return { action: "none", reason: "already-alias" };

  return { action: "create-alias", alias: previousName, aliasNormalized: previousNormalized };
}

/* ------------------------------------------------------------------ */
/* Higiene de apelidos                                                 */
/*                                                                     */
/* Lista problemas para revisão manual. NADA é apagado                */
/* automaticamente: cada remoção exige confirmação explícita no      */
/* admin.                                                              */
/* ------------------------------------------------------------------ */

export type AliasProblemKind =
  | "duplicate"
  | "equals-other-name"
  | "equals-own-name"
  | "orphan-missing"
  | "orphan-inactive";

export const ALIAS_PROBLEM_LABELS: Record<AliasProblemKind, string> = {
  duplicate: "Apelido duplicado",
  "equals-other-name": "Igual ao nome de outro canal",
  "equals-own-name": "Igual ao nome do próprio canal",
  "orphan-missing": "Aponta para canal inexistente",
  "orphan-inactive": "Aponta para canal inativo",
};

export type AliasProblem = {
  alias: ChannelAlias;
  kinds: AliasProblemKind[];
  /** Nome do canal dono do apelido (null se o canal não existe mais). */
  mappingName: string | null;
  detail: string;
};

export function detectAliasProblems(
  mappings: readonly ChannelMapping[],
  aliases: readonly ChannelAlias[],
): AliasProblem[] {
  const byId = new Map(mappings.map((m) => [m.id, m]));
  const nameOwner = new Map<string, ChannelMapping>();
  for (const m of mappings) {
    const key = m.name_normalized || normalizeChannelName(m.name);
    if (key && !nameOwner.has(key)) nameOwner.set(key, m);
  }

  const byNormalized = new Map<string, ChannelAlias[]>();
  for (const a of aliases) {
    const key = a.alias_normalized || normalizeChannelName(a.alias);
    const list = byNormalized.get(key) ?? [];
    list.push(a);
    byNormalized.set(key, list);
  }

  const problems: AliasProblem[] = [];
  for (const a of aliases) {
    const key = a.alias_normalized || normalizeChannelName(a.alias);
    const owner = byId.get(a.mapping_id);
    const kinds: AliasProblemKind[] = [];
    const details: string[] = [];

    const duplicates = byNormalized.get(key) ?? [];
    if (duplicates.length > 1) {
      kinds.push("duplicate");
      const owners = duplicates
        .map((d) => byId.get(d.mapping_id)?.name ?? "(canal inexistente)")
        .join(", ");
      details.push(`mesmo apelido cadastrado ${duplicates.length}× (${owners})`);
    }

    if (!owner) {
      kinds.push("orphan-missing");
      details.push("o canal dono não existe mais; o apelido não resolve para nada");
    } else {
      if (!owner.active) {
        kinds.push("orphan-inactive");
        details.push(`"${owner.name}" está inativo; o site público ignora o apelido`);
      }
      const ownerKey = owner.name_normalized || normalizeChannelName(owner.name);
      if (key && key === ownerKey) {
        kinds.push("equals-own-name");
        details.push(`redundante: já é o nome oficial de "${owner.name}"`);
      }
    }

    const nameClash = key ? nameOwner.get(key) : undefined;
    if (nameClash && nameClash.id !== a.mapping_id) {
      kinds.push("equals-other-name");
      details.push(`"${a.alias}" é o nome oficial de "${nameClash.name}"; o nome oficial vence e o apelido nunca resolve`);
    }

    if (kinds.length) {
      problems.push({
        alias: a,
        kinds,
        mappingName: owner?.name ?? null,
        detail: details.join("; "),
      });
    }
  }

  const priority: Record<AliasProblemKind, number> = {
    "equals-other-name": 0,
    duplicate: 1,
    "orphan-missing": 2,
    "orphan-inactive": 3,
    "equals-own-name": 4,
  };
  problems.sort(
    (x, y) =>
      Math.min(...x.kinds.map((k) => priority[k])) -
        Math.min(...y.kinds.map((k) => priority[k])) ||
      x.alias.alias.localeCompare(y.alias.alias),
  );
  return problems;
}
