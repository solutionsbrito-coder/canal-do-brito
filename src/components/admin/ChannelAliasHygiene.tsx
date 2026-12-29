import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ChevronDown, Stethoscope, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  CHANNEL_ALIASES_QK,
  CHANNEL_MAPPINGS_QK,
  type ChannelAlias,
  type ChannelMapping,
} from "@/hooks/useChannelMappings";
import {
  detectAliasProblems,
  ALIAS_PROBLEM_LABELS,
  type AliasProblem,
} from "@/lib/channelAliases";

/**
 * Higiene de apelidos (Lote D, item 9): lista duplicados, apelido igual
 * ao nome de outro canal, órfãos (canal inexistente/inativo) e
 * redundantes. Remoção só com confirmação explícita, um a um — nunca
 * automática.
 */
export function ChannelAliasHygiene({
  mappings,
  aliases,
}: {
  mappings: readonly ChannelMapping[];
  aliases: readonly ChannelAlias[];
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState<AliasProblem | null>(null);
  const [removing, setRemoving] = useState(false);

  const problems = useMemo(
    () => detectAliasProblems(mappings, aliases),
    [mappings, aliases],
  );

  const remove = async (problem: AliasProblem) => {
    setRemoving(true);
    try {
      const { error } = await supabase
        .from("channel_aliases")
        .delete()
        .eq("id", problem.alias.id);
      if (error) throw error;
      qc.invalidateQueries({ queryKey: CHANNEL_ALIASES_QK });
      qc.invalidateQueries({ queryKey: CHANNEL_MAPPINGS_QK });
      qc.invalidateQueries({ queryKey: ["discovered-channels"] });
      toast.success(`Apelido "${problem.alias.alias}" removido`);
      setConfirming(null);
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao remover apelido");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="rounded-lg border border-border/50 bg-card/40">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm font-semibold"
      >
        <Stethoscope className="h-4 w-4 text-primary" /> Higiene de apelidos
        {problems.length > 0 ? (
          <span className="rounded-full bg-rose-500/30 px-1.5 text-[10px] font-bold text-rose-200">
            {problems.length} problema{problems.length > 1 ? "s" : ""}
          </span>
        ) : (
          <span className="text-xs font-normal text-muted-foreground">nenhum problema</span>
        )}
        <ChevronDown
          className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div className="space-y-2 px-4 pb-4">
          <p className="text-[11px] text-muted-foreground">
            Duplicados, apelido igual ao nome de outro canal e órfãos (canal
            inexistente ou inativo). Nada é removido automaticamente: cada
            remoção pede confirmação.
          </p>
          {problems.length === 0 ? (
            <p className="text-sm text-emerald-200">Nenhum apelido com problema. ✓</p>
          ) : (
            <ul className="space-y-2">
              {problems.map((p) => (
                <li
                  key={p.alias.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-rose-500/25 bg-rose-500/[0.04] p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className="font-semibold">“{p.alias.alias}”</span>
                      <span className="text-xs text-muted-foreground">
                        → {p.mappingName ?? "(canal inexistente)"}
                      </span>
                      {p.kinds.map((k) => (
                        <span
                          key={k}
                          className="rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-100"
                        >
                          {ALIAS_PROBLEM_LABELS[k]}
                        </span>
                      ))}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{p.detail}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="min-h-11 gap-1.5 border-rose-500/40 text-rose-100 hover:bg-rose-500/10"
                    onClick={() => setConfirming(p)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remover apelido
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <AlertDialog open={!!confirming} onOpenChange={(o) => !o && !removing && setConfirming(null)}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o apelido “{confirming?.alias.alias}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming && (
                <>
                  Ele aponta para {confirming.mappingName ? `“${confirming.mappingName}”` : "um canal que não existe mais"} e
                  tem problema: {confirming.detail}. Depois de remover, jogos com esse nome
                  voltam a depender do nome oficial ou de outro apelido.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel className="min-h-11" disabled={removing}>Manter apelido</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                if (confirming) void remove(confirming);
              }}
            >
              {removing ? "Removendo…" : "Remover"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
