import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ImageOff, Loader2, Plus, Star, Check } from "lucide-react";
import type { TMDBResult } from "@/hooks/useTMDB";
import {
  filterSortTmdbResults,
  tmdbResultYear,
  tmdbResultYears,
  type TmdbYearSort,
} from "@/lib/contentCatalog";

const TMDB_IMG = "https://image.tmdb.org/t/p/w300";
const ratingColor = (r: number) => (r >= 7 ? "text-emerald-400" : r >= 5 ? "text-amber-400" : "text-red-400");

interface TMDBSearchGridProps {
  results: TMDBResult[];
  addingId: number | null;
  isAdded: (r: TMDBResult) => boolean;
  onAdd: (r: TMDBResult) => void;
  /** Rótulo do botão quando o item já existe (ex.: "Adicionado" / "Adicionada"). */
  addedLabel?: string;
}

/**
 * Grade compartilhada de resultados do TMDB (Filmes, Séries, Novidades).
 * Lote D: cada resultado mostra o ANO e dá para filtrar/ordenar por ano
 * — é o que separa o remake do original com o mesmo nome.
 */
export const TMDBSearchGrid = ({ results, addingId, isAdded, onAdd, addedLabel = "Adicionado" }: TMDBSearchGridProps) => {
  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const [sort, setSort] = useState<TmdbYearSort>("relevancia");
  const years = useMemo(() => tmdbResultYears(results), [results]);
  const visible = useMemo(
    () => filterSortTmdbResults(results, yearFilter, sort),
    [results, yearFilter, sort],
  );
  if (results.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[10px] text-muted-foreground" htmlFor="tmdb-year-filter">
          Ano
        </label>
        <select
          id="tmdb-year-filter"
          value={yearFilter ?? ""}
          onChange={(e) => setYearFilter(e.target.value ? Number(e.target.value) : null)}
          className="h-11 rounded-lg glass-panel border border-white/[0.08] px-2 text-[11px] text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          aria-label="Filtrar resultados do TMDB por ano"
        >
          <option value="">Todos os anos</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        <label className="text-[10px] text-muted-foreground" htmlFor="tmdb-year-sort">
          Ordenar
        </label>
        <select
          id="tmdb-year-sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as TmdbYearSort)}
          className="h-11 rounded-lg glass-panel border border-white/[0.08] px-2 text-[11px] text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          aria-label="Ordenar resultados do TMDB por ano"
        >
          <option value="relevancia">Relevância</option>
          <option value="ano_desc">Ano (mais novo)</option>
          <option value="ano_asc">Ano (mais antigo)</option>
        </select>
        <span className="text-[10px] text-muted-foreground tabular-nums">
          {visible.length} de {results.length}
        </span>
      </div>
      {visible.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">
          Nenhum resultado de {yearFilter}. Limpe o filtro de ano para ver todos.
        </p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2">
          {visible.map((r) => {
            const already = isAdded(r);
            const label = r.title || r.name || "";
            const year = tmdbResultYear(r);
            return (
              <div key={r.id} className="relative rounded-lg glass-panel overflow-hidden group">
                {r.poster_path ? (
                  <img src={`${TMDB_IMG}${r.poster_path}`} alt={label} className="w-full aspect-[2/3] object-cover" loading="lazy" />
                ) : (
                  <div className="w-full aspect-[2/3] flex items-center justify-center bg-white/[0.02]">
                    <ImageOff className="h-6 w-6 text-muted-foreground/20" />
                  </div>
                )}
                {already && (
                  <div
                    className="absolute top-1 right-1 px-1 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center"
                    aria-hidden
                  >
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </div>
                )}
                {year != null && (
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold tabular-nums">
                    {year}
                  </span>
                )}
                <div className="p-2">
                  <p className="text-[10px] font-semibold truncate">{label}</p>
                  <div className="flex items-center gap-1 text-[9px] text-muted-foreground mt-0.5">
                    <Star className={`h-2 w-2 fill-current ${ratingColor(r.vote_average || 0)}`} />
                    <span>{r.vote_average?.toFixed(1)}</span>
                    {year != null && <span>• {year}</span>}
                  </div>
                </div>
                <Button
                  size="sm"
                  disabled={addingId === r.id || already}
                  className="absolute bottom-0 left-0 right-0 rounded-none h-9 text-[10px] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-opacity"
                  onClick={() => onAdd(r)}
                  aria-label={already ? `${label} já adicionado` : `Adicionar ${label} ao catálogo`}
                >
                  {addingId === r.id ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Plus className="h-3 w-3 mr-1" />}
                  {already ? addedLabel : "Add"}
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
