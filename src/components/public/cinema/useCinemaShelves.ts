import { useMemo } from "react";
import { useActiveNewsReleases, type NewsRelease } from "@/hooks/useNewsReleases";
import { useActiveMovies } from "@/hooks/useMovies";
import { useActiveSeries } from "@/hooks/useSeries";
import {
  dedupeByTmdb,
  isVisibleInVitrine,
  tmdbKey,
} from "@/lib/contentCatalog";

/**
 * Normalized item consumed by the cinema UI (hero, posters, CTA).
 * Source-agnostic: comes from news_releases, featured_movies or featured_series.
 */
export interface CinemaItem {
  id: string;
  source: "release" | "movie" | "series";
  title: string;
  content_type: string; // "movie" | "series" | "tv" | other
  poster_url: string | null;
  backdrop_url: string | null;
  overview: string | null;
  rating: number | null;
  year: number | null;
  genres: string | null;
  tmdb_id: number | null;
  badge_type?: string;
}

export interface CinemaShelf {
  id: "lancamentos";
  title: string;
  emoji: string;
  items: CinemaItem[];
}

const fromRelease = (r: NewsRelease): CinemaItem => ({
  id: `release:${r.id}`,
  source: "release",
  title: r.title,
  content_type: r.content_type ?? "news",
  poster_url: r.image_url,
  backdrop_url: r.backdrop_url,
  overview: r.overview,
  rating: r.rating,
  year: r.year,
  genres: r.genres,
  tmdb_id: r.tmdb_id,
  badge_type: r.badge_type,
});

interface UseCinemaShelvesResult {
  isLoading: boolean;
  /** True only while the hero data source (releases) is loading — prateleiras podem chegar depois. */
  isHeroLoading: boolean;
  isError: boolean;
  /** Rebusca as três fontes (retry do estado de erro, Lote B). */
  refetch: () => void;
  isFetching: boolean;
  heroItems: CinemaItem[];
  shelves: CinemaShelf[];
  /** Combined list (deduped by tipo:tmdb_id) for trailer prefetch. */
  trailerLookup: Array<{ tmdb_id: number | null; content_type: string }>;
  releases: NewsRelease[]; // raw releases for filtered grid + search modal
  /** Unified list (releases + featured movies + featured series) in NewsRelease shape, deduped by tipo:tmdb_id, só visíveis na vitrine. */
  allItems: NewsRelease[];
}

export const useCinemaShelves = (): UseCinemaShelvesResult => {
  const releasesQ = useActiveNewsReleases();
  const moviesQ = useActiveMovies();
  const seriesQ = useActiveSeries();

  const releases = releasesQ.data ?? [];
  const movies = moviesQ.data ?? [];
  const series = seriesQ.data ?? [];

  return useMemo(() => {
    // Lote D — uma fonte por prateleira, sem pôster repetido:
    //  - hero + "Lançamentos" vêm SÓ de Novidades (news_releases);
    //  - Filmes/Séries aparecem SÓ nos carrosséis do catálogo próprio
    //    (CatalogCarousels), que já dizem disponibilidade/saída.
    // Antes Filmes/Séries da Semana repetiam os mesmos títulos dos
    // carrosséis (pôster até 4×) e ignoravam fora-do-catálogo/saída.
    //
    // Título marcado fora do catálogo ou que já saiu (leaves_at
    // passado) some de TODA a vitrine — inclusive da Novidade com o
    // mesmo tipo:tmdb_id. Novidade sem correspondente no catálogo
    // continua (é anúncio de chegada).
    const hiddenKeys = new Set<string>();
    for (const m of movies) {
      const k = tmdbKey("movie", m.tmdb_id);
      if (k && !isVisibleInVitrine(m)) hiddenKeys.add(k);
    }
    for (const s of series) {
      const k = tmdbKey("series", s.tmdb_id);
      if (k && !isVisibleInVitrine(s)) hiddenKeys.add(k);
    }
    const visibleMovies = dedupeByTmdb(
      movies.filter((m) => isVisibleInVitrine(m)),
      () => "movie",
      (m) => m.tmdb_id,
    );
    const visibleSeries = dedupeByTmdb(
      series.filter((s) => isVisibleInVitrine(s)),
      () => "series",
      (s) => s.tmdb_id,
    );
    const visibleReleases = dedupeByTmdb(
      releases.filter((r) => {
        const k = tmdbKey(r.content_type, r.tmdb_id);
        return !k || !hiddenKeys.has(k);
      }),
      (r) => r.content_type,
      (r) => r.tmdb_id,
    );

    const releaseItems = visibleReleases.map(fromRelease);

    const heroPriority = (b?: string) =>
      b === "lancamento" ? 0 : b === "estreia" ? 1 : b === "exclusivo" ? 2 : b === "nova_temporada" ? 3 : 4;

    const heroPool = releaseItems.filter((i) => i.backdrop_url || i.poster_url);
    const heroItems = [...heroPool]
      .sort((a, b) => heroPriority(a.badge_type) - heroPriority(b.badge_type))
      .slice(0, 5);

    const lancamentos = releaseItems.filter(
      (i) => i.badge_type === "lancamento" || i.badge_type === "estreia"
    );

    const shelves: CinemaShelf[] = [
      { id: "lancamentos", title: "Lançamentos", emoji: "🆕", items: lancamentos },
    ].filter((s) => s.items.length > 0) as CinemaShelf[];

    const trailerLookup = dedupeByTmdb(
      [
        ...releaseItems,
        ...visibleMovies.map((m) => ({ tmdb_id: m.tmdb_id, content_type: "movie" })),
        ...visibleSeries.map((s) => ({ tmdb_id: s.tmdb_id, content_type: "series" })),
      ].filter((i) => i.tmdb_id),
      (i) => i.content_type,
      (i) => i.tmdb_id,
    ).map((i) => ({ tmdb_id: i.tmdb_id, content_type: i.content_type }));

    // Lista unificada (grade/busca/stats), dedup por tipo:tmdb_id —
    // filme e série com o mesmo id do TMDB são títulos distintos e
    // os dois ficam. Novidades vencem na repetição exata.
    const movieAsRelease: NewsRelease[] = visibleMovies.map((m) => ({
      id: `movie:${m.id}`,
      title: m.title,
      content_type: "movie",
      badge_type: "novidade",
      image_url: m.poster_url,
      overview: m.overview,
      year: m.year,
      rating: m.rating,
      tmdb_id: m.tmdb_id,
      active: true,
      display_order: 0,
      added_by: null,
      created_at: m.created_at,
      genres: m.genre,
      runtime: null,
      seasons: null,
      tagline: null,
      backdrop_url: m.backdrop_url,
      publish_at: null,
      expires_at: null,
    }));
    const seriesAsRelease: NewsRelease[] = visibleSeries.map((s) => ({
      id: `series:${s.id}`,
      title: s.title,
      content_type: "series",
      badge_type: "novidade",
      image_url: s.poster_url,
      overview: s.overview,
      year: s.year,
      rating: s.rating,
      tmdb_id: s.tmdb_id,
      active: true,
      display_order: 0,
      added_by: null,
      created_at: s.created_at,
      genres: s.genre,
      runtime: null,
      seasons: null,
      tagline: null,
      backdrop_url: s.backdrop_url,
      publish_at: null,
      expires_at: null,
    }));

    const allItems: NewsRelease[] = dedupeByTmdb(
      [...visibleReleases, ...movieAsRelease, ...seriesAsRelease],
      (i) => i.content_type,
      (i) => i.tmdb_id,
    );

    return {
      isLoading: releasesQ.isLoading || moviesQ.isLoading || seriesQ.isLoading,
      isHeroLoading: releasesQ.isLoading,
      isError: releasesQ.isError || moviesQ.isError || seriesQ.isError,
      refetch: () => {
        void releasesQ.refetch();
        void moviesQ.refetch();
        void seriesQ.refetch();
      },
      isFetching: releasesQ.isFetching || moviesQ.isFetching || seriesQ.isFetching,
      heroItems,
      shelves,
      trailerLookup,
      releases: visibleReleases,
      allItems,
    };
  }, [releases, movies, series, releasesQ.isLoading, moviesQ.isLoading, seriesQ.isLoading, releasesQ.isError, moviesQ.isError, seriesQ.isError, releasesQ.isFetching, moviesQ.isFetching, seriesQ.isFetching]);
};
