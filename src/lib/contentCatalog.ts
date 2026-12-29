/**
 * Regras únicas de conteúdo do Lote D (Filmes / Séries / Novidades).
 *
 * Antes cada superfície tinha a sua verdade: a vitrine cinema ignorava
 * `available_in_catalog`/`leaves_at`, o dedup era só por `tmdb_id`
 * (filme e série com o mesmo id do TMDB colidiam — os ids do TMDB são
 * por tipo, movie 100 ≠ tv 100) e "incompleto" tinha três definições.
 * Tudo isso mora aqui agora; telas públicas e admin consomem daqui.
 */

import { getLocalDateString } from "@/lib/gameUtils";

/* ------------------------------------------------------------------ */
/* Tipo + TMDB                                                         */
/* ------------------------------------------------------------------ */

/** Normaliza o tipo de mídia: "tv" (TMDB) e "series" são a mesma coisa. */
export function normalizeMediaType(type: string | null | undefined): string {
  const t = (type ?? "").trim().toLowerCase();
  if (t === "tv" || t === "series" || t === "serie" || t === "série") return "series";
  if (t === "movie" || t === "filme") return "movie";
  return t || "movie";
}

/**
 * Chave de identidade de um título: `tipo:tmdb_id`.
 * Sem tmdb_id não há identidade cruzável — devolve null e o item nunca
 * é deduplicado contra outro (não inventamos igualdade).
 */
export function tmdbKey(
  type: string | null | undefined,
  tmdbId: number | null | undefined,
): string | null {
  if (tmdbId == null || !Number.isFinite(tmdbId) || tmdbId <= 0) return null;
  return `${normalizeMediaType(type)}:${tmdbId}`;
}

/**
 * Remove repetições exatas de `tipo:tmdb_id`, mantendo a primeira
 * ocorrência (quem chama ordena por prioridade da fonte). Mesmo id em
 * tipos diferentes NÃO é duplicata: são títulos distintos no TMDB.
 */
export function dedupeByTmdb<T>(
  items: T[],
  getType: (item: T) => string | null | undefined,
  getTmdbId: (item: T) => number | null | undefined,
): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = tmdbKey(getType(item), getTmdbId(item));
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/* ------------------------------------------------------------------ */
/* Disponibilidade na vitrine pública                                  */
/* ------------------------------------------------------------------ */

export interface CatalogAvailabilityFields {
  available_in_catalog?: boolean | null;
  leaves_at?: string | null;
}

export type CatalogAvailability = "disponivel" | "fora_do_catalogo" | "saiu";

/**
 * Estado do título no catálogo próprio (data local de Brasília):
 * - `fora_do_catalogo`: admin marcou available_in_catalog = false;
 * - `saiu`: leaves_at já passou (ontem ou antes) — saiu da vitrine;
 * - `disponivel`: o resto, incluindo leaves_at = hoje (último dia,
 *   com selo "Sai em breve") e títulos pré-migration (null = disponível).
 */
export function catalogAvailability(
  item: CatalogAvailabilityFields,
  today: string = getLocalDateString(),
): CatalogAvailability {
  if (item.available_in_catalog === false) return "fora_do_catalogo";
  const leaves = item.leaves_at?.slice(0, 10);
  if (leaves && /^\d{4}-\d{2}-\d{2}$/.test(leaves) && leaves < today) return "saiu";
  return "disponivel";
}

/**
 * Escolha do Lote D: título fora do catálogo ou que já saiu SOME da
 * vitrine pública (prateleiras, hero, grade, busca). O admin continua
 * vendo o título na lista, com selo — nada é apagado nem desativado.
 */
export function isVisibleInVitrine(
  item: CatalogAvailabilityFields,
  today: string = getLocalDateString(),
): boolean {
  return catalogAvailability(item, today) === "disponivel";
}

/* ------------------------------------------------------------------ */
/* "Incompleto" — definição única                                      */
/* ------------------------------------------------------------------ */

export interface ContentCompletenessFields {
  poster_url?: string | null;
  /** Novidades guardam o pôster em image_url. */
  image_url?: string | null;
  backdrop_url?: string | null;
  overview?: string | null;
  genre?: string | null;
  /** Novidades guardam o gênero em genres. */
  genres?: string | null;
  year?: number | null;
}

const blank = (v: string | null | undefined) => !v || v.trim() === "";

/**
 * O que falta para o título estar completo na vitrine — MESMA lista em
 * Filmes, Séries, Novidades, checklist do dashboard e selo da linha.
 * Só metadado que o refresh do TMDB resolve; categoria/link do catálogo
 * próprio são pendência do formulário (missingCatalogFields), não
 * entram aqui para o botão "atualizar incompletos" não virar loop.
 */
export function missingContentFields(item: ContentCompletenessFields): string[] {
  const missing: string[] = [];
  if (blank(item.poster_url) && blank(item.image_url)) missing.push("pôster");
  if (blank(item.backdrop_url)) missing.push("fundo");
  if (blank(item.overview)) missing.push("sinopse");
  if (blank(item.genre) && blank(item.genres)) missing.push("categoria/gênero");
  if (!item.year) missing.push("ano");
  return missing;
}

export function isIncompleteContent(item: ContentCompletenessFields): boolean {
  return missingContentFields(item).length > 0;
}

/* ------------------------------------------------------------------ */
/* Busca TMDB com ano                                                  */
/* ------------------------------------------------------------------ */

export interface TmdbDatedResult {
  release_date?: string;
  first_air_date?: string;
}

/** Ano de lançamento/estreia do resultado TMDB (null se não veio). */
export function tmdbResultYear(result: TmdbDatedResult): number | null {
  const raw = result.release_date || result.first_air_date || "";
  const year = Number(raw.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

export type TmdbYearSort = "relevancia" | "ano_desc" | "ano_asc";

/**
 * Filtra por ano (quando escolhido) e ordena por ano sem mexer na
 * ordem de relevância do TMDB no modo padrão. Sem ano vai para o fim
 * nas ordenações por ano — não some da lista.
 */
export function filterSortTmdbResults<T extends TmdbDatedResult>(
  results: T[],
  year: number | null,
  sort: TmdbYearSort,
): T[] {
  const filtered = year == null ? [...results] : results.filter((r) => tmdbResultYear(r) === year);
  if (sort === "relevancia") return filtered;
  const dir = sort === "ano_desc" ? -1 : 1;
  return filtered.sort((a, b) => {
    const ya = tmdbResultYear(a);
    const yb = tmdbResultYear(b);
    if (ya == null && yb == null) return 0;
    if (ya == null) return 1;
    if (yb == null) return -1;
    return (ya - yb) * dir;
  });
}

/** Anos presentes nos resultados, do mais novo para o mais antigo. */
export function tmdbResultYears(results: TmdbDatedResult[]): number[] {
  const years = new Set<number>();
  for (const r of results) {
    const y = tmdbResultYear(r);
    if (y != null) years.add(y);
  }
  return [...years].sort((a, b) => b - a);
}
