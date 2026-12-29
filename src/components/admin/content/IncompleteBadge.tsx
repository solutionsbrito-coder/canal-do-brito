import { AlertTriangle } from "lucide-react";
import {
  missingContentFields,
  type ContentCompletenessFields,
} from "@/lib/contentCatalog";

/**
 * Selo único de "incompleto" (Lote D) — mesma definição e mesmo texto
 * em Filmes, Séries e Novidades. `extraMissing` soma pendências que
 * não são do TMDB (ex.: categoria/link do catálogo próprio) só na
 * exibição; a contagem de incompletos usa missingContentFields.
 */
export const IncompleteBadge = ({
  item,
  extraMissing = [],
  className = "",
}: {
  item: ContentCompletenessFields;
  extraMissing?: string[];
  className?: string;
}) => {
  const missing = [...missingContentFields(item), ...extraMissing];
  if (missing.length === 0) return null;
  return (
    <p
      className={`text-[10px] text-amber-400/80 mt-0.5 truncate ${className}`}
      title={`Faltando: ${missing.join(", ")}`}
    >
      <AlertTriangle className="inline h-2.5 w-2.5 mr-1 -mt-px" aria-hidden />
      Incompleto · falta {missing.join(", ")}
    </p>
  );
};
