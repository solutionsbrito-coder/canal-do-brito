import { describe, it, expect } from "vitest";
import {
  catalogAvailability,
  dedupeByTmdb,
  filterSortTmdbResults,
  isIncompleteContent,
  isVisibleInVitrine,
  missingContentFields,
  tmdbKey,
  tmdbResultYear,
  tmdbResultYears,
} from "@/lib/contentCatalog";
import { buildCatalogCarousels, onlyAvailable, toCatalogTitle } from "@/lib/catalogCarousels";

const TODAY = "2026-12-29";
const raw = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  tmdb_id: 100,
  title: "Filme X",
  poster_url: "p.jpg",
  year: 2025,
  genre: "Ação",
  created_at: "2026-12-20T00:00:00Z",
  ...over,
});

describe("Lote D — vitrine respeita disponibilidade/saída", () => {
  it("fora do catálogo e leaves_at passado somem; hoje é o último dia visível", () => {
    expect(catalogAvailability({ available_in_catalog: false }, TODAY)).toBe("fora_do_catalogo");
    expect(catalogAvailability({ available_in_catalog: true, leaves_at: "2026-12-28" }, TODAY)).toBe("saiu");
    expect(catalogAvailability({ available_in_catalog: true, leaves_at: "2026-12-29" }, TODAY)).toBe("disponivel");
    expect(catalogAvailability({ available_in_catalog: true, leaves_at: "2027-01-10" }, TODAY)).toBe("disponivel");
    expect(catalogAvailability({ available_in_catalog: null, leaves_at: null }, TODAY)).toBe("disponivel");
    expect(isVisibleInVitrine({ leaves_at: "2020-01-01" }, TODAY)).toBe(false);
  });

  it("carrosséis excluem fora/saiu em todas as prateleiras", () => {
    const c = buildCatalogCarousels(
      [
        raw({ id: "ok", tmdb_id: 1, featured: true }),
        raw({ id: "fora", tmdb_id: 2, available_in_catalog: false, featured: true }),
        raw({ id: "saiu", tmdb_id: 3, leaves_at: "2026-12-01", featured: true }),
      ],
      [raw({ id: "serie-saiu", tmdb_id: 4, leaves_at: "2026-01-01" })],
      TODAY,
    );
    const ids = [...c.novos, ...c.emAlta, ...c.maratonar].map((t) => t.id);
    expect(ids).toEqual(["ok"]);
    expect(onlyAvailable([toCatalogTitle("movie", raw({ leaves_at: "2026-12-28" }))], TODAY)).toEqual([]);
  });
});

describe("Lote D — dedup tipo:tmdb", () => {
  it("mesmo id em filme e série são títulos distintos; repetição exata cai", () => {
    expect(tmdbKey("movie", 100)).toBe("movie:100");
    expect(tmdbKey("tv", 100)).toBe("series:100");
    expect(tmdbKey("series", 100)).toBe("series:100");
    expect(tmdbKey("movie", null)).toBeNull();
    const items = [
      { type: "movie", tmdb_id: 100, id: "f1" },
      { type: "series", tmdb_id: 100, id: "s1" },
      { type: "tv", tmdb_id: 100, id: "s1-dup" },
      { type: "movie", tmdb_id: 100, id: "f1-dup" },
      { type: "movie", tmdb_id: null, id: "sem-id-1" },
      { type: "movie", tmdb_id: null, id: "sem-id-2" },
    ];
    expect(dedupeByTmdb(items, (i) => i.type, (i) => i.tmdb_id).map((i) => i.id)).toEqual([
      "f1", "s1", "sem-id-1", "sem-id-2",
    ]);
  });

  it("prateleiras do catálogo não repetem pôster entre si nem tipo:tmdb", () => {
    const c = buildCatalogCarousels(
      [
        raw({ id: "destaque", tmdb_id: 1, featured: true, created_at: "2026-12-28T00:00:00Z" }),
        raw({ id: "destaque-dup", tmdb_id: 1, featured: true, created_at: "2026-12-27T00:00:00Z" }),
        raw({ id: "novo", tmdb_id: 2, created_at: "2026-12-26T00:00:00Z" }),
      ],
      [
        raw({ id: "serie-mesmo-id", tmdb_id: 1, created_at: "2026-12-25T00:00:00Z" }),
        raw({ id: "serie", tmdb_id: 3, created_at: "2026-12-24T00:00:00Z" }),
      ],
      TODAY,
    );
    expect(c.emAlta.map((t) => t.id)).toEqual(["destaque"]);
    expect(c.novos.map((t) => t.id)).toEqual(["novo", "serie-mesmo-id", "serie"]);
    expect(c.maratonar).toEqual([]);
    const all = [...c.emAlta, ...c.novos, ...c.maratonar].map((t) => `${t.kind}:${t.id}`);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("Lote D — incompleto unificado", () => {
  it("mesma definição para filme/série (genre/poster) e novidade (genres/image)", () => {
    const complete = {
      poster_url: "p.jpg", backdrop_url: "b.jpg", overview: "sinopse",
      genre: "Ação", year: 2025,
    };
    expect(missingContentFields(complete)).toEqual([]);
    expect(isIncompleteContent(complete)).toBe(false);
    expect(missingContentFields({ ...complete, poster_url: null, overview: "  " }))
      .toEqual(["pôster", "sinopse"]);
    expect(missingContentFields({
      image_url: "p.jpg", backdrop_url: "b.jpg", overview: "s", genres: null, year: null,
    })).toEqual(["categoria/gênero", "ano"]);
    expect(isIncompleteContent({})).toBe(true);
  });
});

describe("Lote D — busca TMDB com ano", () => {
  const results = [
    { id: 1, title: "Duna", release_date: "1984-12-14" },
    { id: 2, title: "Duna", release_date: "2021-10-22" },
    { id: 3, title: "Sem data" },
    { id: 4, name: "Série", first_air_date: "2024-11-17" },
  ];
  it("extrai ano de filme e série, filtra e ordena", () => {
    expect(results.map(tmdbResultYear)).toEqual([1984, 2021, null, 2024]);
    expect(tmdbResultYears(results)).toEqual([2024, 2021, 1984]);
    expect(filterSortTmdbResults(results, 2021, "relevancia").map((r) => r.id)).toEqual([2]);
    expect(filterSortTmdbResults(results, null, "ano_desc").map((r) => r.id)).toEqual([4, 2, 1, 3]);
    expect(filterSortTmdbResults(results, null, "ano_asc").map((r) => r.id)).toEqual([1, 2, 4, 3]);
    expect(filterSortTmdbResults(results, null, "relevancia").map((r) => r.id)).toEqual([1, 2, 3, 4]);
  });
});
