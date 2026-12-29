/**
 * Diff de configurações (Lote C, item 11): gravar só os campos alterados,
 * em vez de reescrever o objeto inteiro a cada save. Campos JSON são
 * comparados pela forma serializada canónica — reformatação (espaços,
 * ordem de chaves dentro de objetos é preservada pelo JSON.parse, mas
 * indentação não conta como alteração).
 */

export interface SettingChange {
  key: string;
  value: string;
}

/** Serializa JSON de forma canónica; devolve null se não for JSON válido. */
function canonicalJson(raw: string): string | null {
  try {
    return JSON.stringify(JSON.parse(raw));
  } catch {
    return null;
  }
}

function valuesEqual(loaded: string, current: string, isJson: boolean): boolean {
  if (loaded === current) return true;
  if (!isJson) return false;
  const a = canonicalJson(loaded);
  const b = canonicalJson(current);
  // Se algum lado não parseia, cai para a comparação literal já feita acima.
  return a !== null && b !== null && a === b;
}

/**
 * Devolve apenas as chaves de `current` cujo valor difere do carregado.
 * `loaded` deve já trazer os defaults aplicados (o mesmo que o formulário
 * mostra ao abrir), para um campo ausente na BD não virar "alteração".
 */
export function diffSettings(
  loaded: Record<string, string>,
  current: Record<string, string>,
  jsonKeys: readonly string[] = [],
): SettingChange[] {
  const json = new Set(jsonKeys);
  const changes: SettingChange[] = [];
  for (const key of Object.keys(current)) {
    const before = loaded[key] ?? "";
    const after = current[key] ?? "";
    if (!valuesEqual(before, after, json.has(key))) {
      changes.push({ key, value: after });
    }
  }
  return changes;
}
