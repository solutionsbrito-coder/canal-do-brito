import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, History } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  buildChannelHistory,
  formatHistoryDate,
  type ChannelAuditRow,
} from "@/lib/channelHistory";
import { cn } from "@/lib/utils";

// E6 — "Histórico deste canal" no diálogo Editar mapeamento.
// Lê audit_logs (RLS só-admin): alterações do canal e dos apelidos dele.
// Apelidos só são registrados desde 02/01/2027 (migration 0004) e a poda
// diária de audit_logs tem janela desconhecida — a nota na UI é honesta
// sobre isso, sem prometer memória longa.

function quoteOrValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function ChannelHistorySection({
  channelId,
  channelName,
  aliasNames = {},
}: {
  channelId: string;
  channelName: string;
  /** Apelidos atuais do canal (id -> nome), para ligar updates de apelido. */
  aliasNames?: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["channel-history", channelId],
    enabled: open,
    // Sem cache: expandir sempre busca de novo. Com staleTime, alterar um
    // apelido e reabrir em <30s mostrava a foto antiga (remoção invisível,
    // falha ao vivo 02/01/2027). Consulta indexada, só ao expandir.
    staleTime: 0,
    queryFn: async (): Promise<ChannelAuditRow[]> => {
      const id = quoteOrValue(channelId);
      const aliasIds = Object.keys(aliasNames);
      const { data, error } = await supabase
        .from("audit_logs")
        .select("id, action, entity, actor_id, created_at, payload")
        .in("entity", ["channel_logo_mappings", "channel_aliases"])
        .or(
          [
            `payload->>id.eq.${id}`,
            `payload->>mapping_id.eq.${id}`,
            `payload->changed->mapping_id->>to.eq.${id}`,
            `payload->changed->mapping_id->>from.eq.${id}`,
            `payload->>target.eq.${quoteOrValue(channelName)}`,
            `payload->>source.eq.${quoteOrValue(channelName)}`,
            ...(aliasIds.length
              ? [`payload->>id.in.(${aliasIds.map(quoteOrValue).join(",")})`]
              : []),
          ].join(","),
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as ChannelAuditRow[];
    },
  });

  const history = data ? buildChannelHistory(data, channelId, channelName, 20, { aliasNames }) : null;

  return (
    <div className="rounded-md border border-border/40 bg-card/40 p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 text-left"
      >
        <History className="h-4 w-4 text-muted-foreground" />
        <span className="flex-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Histórico deste canal
        </span>
        <ChevronDown
          className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <div className="space-y-2 pt-1">
          {isLoading && (
            <p className="text-[11px] text-muted-foreground">Carregando histórico…</p>
          )}
          {error && (
            <p className="text-[11px] text-amber-200">
              Não foi possível carregar o histórico agora. O restante do diálogo continua normal.
            </p>
          )}
          {history && history.entries.length === 0 && (
            <p className="text-[11px] text-muted-foreground">Sem alterações registradas.</p>
          )}
          {history && history.entries.length > 0 && (
            <ul className="space-y-1.5">
              {history.entries.map((entry) => (
                <li key={entry.id} className="text-[11px] leading-snug">
                  <span className="text-muted-foreground">
                    {formatHistoryDate(entry.createdAt)} ·{" "}
                    {entry.actor === "admin" ? "admin" : "sistema"} —{" "}
                  </span>
                  <span>{entry.lines.join("; ")}</span>
                </li>
              ))}
            </ul>
          )}
          {history && history.hiddenReorders > 0 && (
            <p className="text-[10px] text-muted-foreground">
              {history.hiddenReorders} reordenação(ões) de lista ocultada(s).
            </p>
          )}
          <p className="text-[10px] text-muted-foreground">
            Apelidos passaram a ser registrados em 02/01/2027; alterações anteriores de apelido
            não aparecem aqui.
          </p>
        </div>
      )}
    </div>
  );
}
