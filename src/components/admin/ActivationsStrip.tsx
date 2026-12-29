import { AlertTriangle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCountdown } from "@/lib/dateUtils";
import { formatShortDateTime } from "@/lib/gameUtils";
import {
  classifyScheduled,
  formatOverdueDuration,
  useScheduledItems,
} from "@/components/admin/UpcomingActivations";

/**
 * Faixa compacta de ativações na Programação: próxima ativação agendada +
 * aviso de vencidos, reusando a MESMA query e a MESMA classificação
 * (classifyScheduled) do painel do dashboard — sem lógica divergente.
 */
export const ActivationsStrip = () => {
  const { data: items, isLoading, isError, refetch } = useScheduledItems();

  if (isLoading) {
    return (
      <div className="glass-panel flex min-h-11 items-center gap-2 rounded-xl border border-amber-500/[0.15] px-3 py-2 text-[11px] text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" aria-hidden />
        Verificando ativações agendadas…
      </div>
    );
  }

  if (isError) {
    return (
      <div
        role="alert"
        className="glass-panel flex flex-wrap items-center gap-2 rounded-xl border border-rose-500/25 px-3 py-2"
      >
        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden />
        <p className="min-w-0 flex-1 text-[11px] font-semibold text-foreground">
          Não foi possível verificar as ativações agendadas — pode haver item vencido sem aparecer aqui.
        </p>
        <Button size="sm" variant="outline" onClick={() => void refetch()} className="min-h-11 text-[11px]">
          Tentar de novo
        </Button>
      </div>
    );
  }

  const { upcoming, overdue } = classifyScheduled(items ?? [], Date.now());
  const next = upcoming[0];
  const worst = overdue[0];
  const anyBeyondGrace = overdue.some((o) => o.beyondGrace);

  if (!next && overdue.length === 0) {
    return (
      <div className="glass-panel flex min-h-11 items-center gap-2 rounded-xl border border-white/[0.06] px-3 py-2 text-[11px] text-muted-foreground">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Nenhuma ativação agendada pendente.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {overdue.length > 0 && worst && (
        <div
          role="alert"
          className={`glass-panel flex min-h-11 flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${
            anyBeyondGrace ? "border-rose-500/30 bg-rose-500/[0.06]" : "border-amber-500/25 bg-amber-500/[0.05]"
          }`}
        >
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${anyBeyondGrace ? "text-rose-400" : "text-amber-400"}`}
            aria-hidden
          />
          <p className="min-w-0 flex-1 text-[11px] text-foreground">
            <strong>
              {overdue.length} agendado{overdue.length !== 1 ? "s" : ""} vencido{overdue.length !== 1 ? "s" : ""}
            </strong>{" "}
            aguardando ativação — o mais antigo há {formatOverdueDuration(worst.overdueMs)} ({worst.item.label}).
            {anyBeyondGrace
              ? " Já passou do ciclo do job: a ativação automática pode ter parado."
              : " Deve publicar no próximo ciclo do job."}
          </p>
        </div>
      )}
      {next && (
        <div className="glass-panel flex min-h-11 flex-wrap items-center gap-2 rounded-xl border border-amber-500/[0.15] px-3 py-2">
          <Clock className="h-4 w-4 shrink-0 text-amber-400" aria-hidden />
          <p className="min-w-0 flex-1 text-[11px] text-foreground">
            Próxima ativação: <strong>{next.label}</strong> · publica{" "}
            {formatShortDateTime(new Date(next.publish_at))} ({formatCountdown(next.publish_at)})
            {upcoming.length > 1 ? ` · +${upcoming.length - 1} na fila` : ""}
          </p>
        </div>
      )}
    </div>
  );
};
