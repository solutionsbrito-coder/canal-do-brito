/**
 * Carrosséis do catálogo próprio (Lote 2 + Lote D).
 *
 * Regra: SÓ entra título visível na vitrine — disponível no catálogo
 * próprio E que ainda não saiu (leaves_at passado sai da vitrine;
 * ver isVisibleInVitrine em contentCatalog). Títulos pré-Lote 1
 * chegam com null e valem como disponíveis.
 *
 * Lote D: dedup por tipo:tmdb_id e prateleiras SEM repetição entre si
 * (antes o mesmo pôster aparecia em Novos + Em alta + Maratonar e
 * ainda nas prateleiras cinema). Prioridade: Em alta (destaque do
 * admin) > Novos (recentes) > Maratonar (séries restantes).
 *
 * "Sai em breve" = leaves_at dentro dos próximos 14 dias (ou hoje).
 * A comparação usa a data local de Brasília, como o resto do app.
 */

import { normalizeCatalogFields } from "@/lib/catalogFields";
import { dedupeByTmdb, isVisibleInVitrine } from "@/lib/contentCatalog";
import { getLocalDateString } from "@/lib/gameUtils";

export interface CatalogTitle {
  id: string;
  kind: "movie" | "series";
  title: string;
  poster_url: string | null;
  year: number | null;
  genre: string | null;
  created_at: string;
  available_in_catalog: boolean;
  catalog_category: string | null;
  featured: boolean;
  leaves_at: string | null;
  tmdb_id: number | null;
}

type RawTitle = {
  id: string;
  tmdb_id?: number | null;
  title: string;
  poster_url: string | null;
  year: number | null;
  genre: string | null;
  created_at: string;
  available_in_catalog?: boolean | null;
  catalog_category?: string | null;
  featured?: boolean | null;
  leaves_at?: string | null;
};

export function toCatalogTitle(
  kind: "movie" | "series",
  raw: RawTitle,
): CatalogTitle {
  const f = normalizeCatalogFields({
    available_in_catalog: raw.available_in_catalog ?? undefined,
    catalog_category: raw.catalog_category,
    featured: raw.featured ?? undefined,
    leaves_at: raw.leaves_at,
  });
  return {
    id: raw.id,
    kind,
    title: raw.title,
    poster_url: raw.poster_url,
    year: raw.year,
    genre: raw.genre,
    created_at: raw.created_at,
    available_in_catalog: f.available_in_catalog,
    catalog_category: f.catalog_category,
    featured: f.featured,
    leaves_at: f.leaves_at,
    tmdb_id: raw.tmdb_id ?? null,
  };
}

/**
 * Só os visíveis na vitrine (disponível e ainda não saiu) — o filtro
 * que todos os carrosséis usam. `today` injetável para teste.
 */
export function onlyAvailable(
  titles: CatalogTitle[],
  today?: string,
): CatalogTitle[] {
  return titles.filter((t) => isVisibleInVitrine(t, today));
}

/** leaves_at hoje ou nos próximos `days` dias (padrão 14). */
export function isLeavingSoon(
  leavesAt: string | null,
  days = 14,
  today: string = getLocalDateString(),
): boolean {
  if (!leavesAt) return false;
  const [y, m, d] = leavesAt.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!y || !ty) return false;
  const leave = Date.UTC(y, m - 1, d);
  const now = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((leave - now) / 86_400_000);
  return diffDays >= 0 && diffDays <= days;
}

export interface CatalogCarousels {
  /** Disponíveis, mais recentes primeiro. */
  novos: CatalogTitle[];
  /** Disponíveis marcados como destaque no admin. */
  emAlta: CatalogTitle[];
  /** Séries disponíveis (maratona de fim de semana); se não houver
   *  série, completa com filmes disponíveis. */
  maratonar: CatalogTitle[];
}

export function buildCatalogCarousels(
  movies: RawTitle[],
  series: RawTitle[],
  today?: string,
): CatalogCarousels {
  const all = dedupeByTmdb(
    onlyAvailable(
      [
        ...movies.map((m) => toCatalogTitle("movie", m)),
        ...series.map((s) => toCatalogTitle("series", s)),
      ],
      today,
    ),
    (t) => t.kind,
    (t) => t.tmdb_id,
  );
  const byRecent = [...all].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // Prateleiras disjuntas: quem já apareceu numa não repete na outra.
  const used = new Set<string>();
  const take = (pool: CatalogTitle[]) => {
    const shelf = pool.filter((t) => !used.has(`${t.kind}:${t.id}`)).slice(0, 12);
    shelf.forEach((t) => used.add(`${t.kind}:${t.id}`));
    return shelf;
  };
  const emAlta = take(byRecent.filter((t) => t.featured));
  const novos = take(byRecent);
  const seriesRest = byRecent.filter((t) => t.kind === "series" && !used.has(`${t.kind}:${t.id}`));
  const maratonar = take(seriesRest.length > 0 ? seriesRest : byRecent);
  return { novos, emAlta, maratonar };
}
