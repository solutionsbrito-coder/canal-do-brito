/**
 * Estado da Programação do admin na URL (?date=YYYY-MM-DD&q=busca).
 *
 * Deep-linkável: refresh e voltar/avançar mantêm data + busca. Os outros
 * parâmetros (ex.: ?tab=categories) são preservados — só date/q mudam.
 */

export interface AdminProgramacaoUrlState {
  date: string;
  q: string;
}

/** YYYY-MM-DD de verdade (rejeita 2026-02-30, 30/12/2026, lixo). */
export function isValidProgrammingDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function parseAdminProgramacaoParams(
  params: URLSearchParams,
  fallbackDate: string,
): AdminProgramacaoUrlState {
  const date = params.get("date");
  return {
    date: isValidProgrammingDate(date) ? date : fallbackDate,
    q: params.get("q") ?? "",
  };
}

/**
 * Devolve novos params com date/q aplicados, preservando o resto (tab etc.).
 * q vazio sai da URL; date inválida não entra (mantém a anterior, se houver).
 */
export function applyAdminProgramacaoParams(
  prev: URLSearchParams,
  patch: Partial<AdminProgramacaoUrlState>,
): URLSearchParams {
  const next = new URLSearchParams(prev);
  if (patch.date !== undefined && isValidProgrammingDate(patch.date)) {
    next.set("date", patch.date);
  }
  if (patch.q !== undefined) {
    const q = patch.q.trim();
    if (q) next.set("q", patch.q);
    else next.delete("q");
  }
  return next;
}
