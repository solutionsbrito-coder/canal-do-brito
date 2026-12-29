import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GripVertical, ImageOff, Pencil, RefreshCw, Star, Trash2 } from "lucide-react";
import { missingCatalogFields, normalizeCatalogFields } from "@/lib/catalogFields";
import { catalogAvailability, missingContentFields } from "@/lib/contentCatalog";
import { IncompleteBadge } from "./IncompleteBadge";

const ratingColor = (r: number) => (r >= 7 ? "text-emerald-400" : r >= 5 ? "text-amber-400" : "text-red-400");

export interface ContentRowItem {
  id: string;
  title: string;
  poster_url: string | null;
  year: number | null;
  rating: number | null;
  genre: string | null;
  active: boolean;
  overview?: string | null;
  backdrop_url?: string | null;
  /** Lote 1 — catálogo próprio (ausente = título pré-migration). */
  available_in_catalog?: boolean | null;
  catalog_category?: string | null;
  internal_link?: string | null;
  featured?: boolean | null;
  leaves_at?: string | null;
}

/**
 * O que falta para o item ficar "completo" — definição única do
 * Lote D (missingContentFields) + pendências do catálogo próprio.
 */
export const getMissingFields = (item: ContentRowItem): string[] => [
  ...missingContentFields(item),
  ...missingCatalogFields(normalizeCatalogFields(item)),
];

interface SortableContentRowProps {
  item: ContentRowItem;
  refreshing: boolean;
  disabled: boolean;
  selected: boolean;
  selectionMode: boolean;
  dragDisabled?: boolean;
  /** Classe de cor do gênero/hover, ex.: "text-blue-400/70" */
  genreClass?: string;
  hoverClass?: string;
  onSelectChange: (id: string, checked: boolean) => void;
  onRefresh: () => void;
  onToggle: (active: boolean) => void;
  onDelete: () => void;
  /** Lote 1: abre o formulário de catálogo próprio do título. */
  onEditCatalog?: () => void;
}

/** Linha arrastável compartilhada por Filmes e Séries. */
export const SortableContentRow = ({
  item,
  refreshing,
  disabled,
  selected,
  selectionMode,
  dragDisabled,
  genreClass = "text-blue-400/70",
  hoverClass = "hover:text-blue-400",
  onSelectChange,
  onRefresh,
  onToggle,
  onDelete,
  onEditCatalog,
}: SortableContentRowProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: disabled || dragDisabled,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 10 : ("auto" as const),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-2 rounded-lg glass-panel p-3 transition-colors ${selected ? "ring-1 ring-primary/40 bg-primary/[0.04]" : ""}`}
    >
      <div className="flex items-center justify-center h-11 w-7 -ml-1">
        {selectionMode ? (
          <Checkbox
            checked={selected}
            onCheckedChange={(v) => onSelectChange(item.id, !!v)}
            disabled={disabled}
            aria-label={`Selecionar ${item.title}`}
          />
        ) : (
          <button
            type="button"
            {...attributes}
            {...listeners}
            disabled={disabled || dragDisabled}
            className="touch-none h-11 w-7 flex items-center justify-center text-muted-foreground/50 hover:text-foreground cursor-grab active:cursor-grabbing disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label={dragDisabled ? `Reordenar indisponível com filtros ativos` : `Arrastar para reordenar ${item.title}`}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
      </div>

      {item.poster_url ? (
        <img src={item.poster_url} alt={item.title} className="h-14 w-10 rounded-md object-cover shrink-0" loading="lazy" />
      ) : (
        <div className="h-14 w-10 rounded-md bg-white/[0.03] flex items-center justify-center shrink-0">
          <ImageOff className="h-3.5 w-3.5 text-muted-foreground/20" />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold truncate flex items-center gap-1.5">
          <span className="truncate">{item.title}</span>
          {!item.active && (
            <span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground/60 border border-white/10 rounded px-1 shrink-0">
              oculto
            </span>
          )}
        </p>
        <p className="text-[10px] text-muted-foreground/60 mt-0.5 flex items-center gap-1 flex-wrap">
          {item.year && <span>{item.year}</span>}
          {item.rating != null && (
            <>
              <Star className={`h-2 w-2 fill-current ${ratingColor(item.rating)}`} />
              <span className={ratingColor(item.rating)}>{item.rating}</span>
            </>
          )}
          {item.genre && <span className={`${genreClass} truncate`}>• {item.genre}</span>}
          {item.featured ? <span className="text-amber-300">• Destaque</span> : null}
          {catalogAvailability(item) === "fora_do_catalogo" ? <span className="text-white/50">• Fora do catálogo (não aparece na vitrine)</span> : null}
          {catalogAvailability(item) === "saiu" ? <span className="text-white/50">• Saiu do catálogo em {item.leaves_at} (não aparece na vitrine)</span> : null}
          {catalogAvailability(item) === "disponivel" && item.leaves_at ? <span className="text-white/50">• Sai em {item.leaves_at}</span> : null}
          {item.catalog_category ? <span className="text-white/50 truncate">• {item.catalog_category}</span> : null}
        </p>
        <IncompleteBadge
          item={item}
          extraMissing={missingCatalogFields(normalizeCatalogFields(item))}
        />
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        {onEditCatalog && (
          <Button
            size="icon"
            variant="ghost"
            className="h-11 w-11 rounded-lg text-muted-foreground hover:text-foreground transition-all duration-200"
            disabled={disabled}
            onClick={onEditCatalog}
            aria-label={`Editar catálogo próprio de ${item.title}`}
            title="Catálogo próprio: disponível, categoria, link interno, destaque, saída"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          className={`h-11 w-11 rounded-lg text-muted-foreground ${hoverClass} transition-all duration-200`}
          disabled={refreshing || disabled}
          onClick={onRefresh}
          aria-label={`Atualizar dados de ${item.title} via TMDB`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
        </Button>
        <Switch
          checked={item.active}
          disabled={disabled}
          onCheckedChange={onToggle}
          aria-label={`${item.active ? "Desativar" : "Ativar"} ${item.title}`}
        />
        <Button
          size="icon"
          variant="ghost"
          className="h-11 w-11 rounded-lg text-destructive hover:bg-destructive/10 transition-all duration-200"
          disabled={disabled}
          onClick={onDelete}
          aria-label={`Remover ${item.title}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};
