import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { HardDrive, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { ChannelMapping } from "@/hooks/useChannelMappings";
import {
  CHANNEL_LOGOS_BUCKET,
  buildBucketReport,
  formatBytes,
  type BucketFile,
  type BucketReport,
} from "@/lib/channelBucket";

const PAGE_SIZE = 1000;
const MAX_FILES = 10_000;

/**
 * Relatório do bucket de logos (Lote D, item 10) — SOMENTE LEITURA.
 * Lista arquivos que nenhum cadastro referencia (uploads substituídos
 * que ficaram para trás), com tamanhos. Não apaga nada: limpeza é uma
 * etapa separada, com autorização própria.
 *
 * A listagem roda só ao clicar (nada de consulta ao abrir a tela) e usa
 * a sessão do admin logado; se a permissão de listagem não existir, o
 * erro aparece aqui em vez de fingir bucket vazio.
 */
export function ChannelBucketReport({ mappings }: { mappings: readonly ChannelMapping[] }) {
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<BucketReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const files: BucketFile[] = [];
      let hitCap = false;

      const listPrefix = async (prefix: string, depth: number): Promise<void> => {
        let offset = 0;
        for (;;) {
          const { data, error: listErr } = await supabase.storage
            .from(CHANNEL_LOGOS_BUCKET)
            .list(prefix, {
              limit: PAGE_SIZE,
              offset,
              sortBy: { column: "name", order: "asc" },
            });
          if (listErr) throw listErr;
          const entries = data ?? [];
          for (const entry of entries) {
            const path = prefix ? `${prefix}/${entry.name}` : entry.name;
            // Pasta no Storage: sem id/metadata. Desce um nível (uploads
            // atuais são planos, mas o relatório não pode fingir que
            // subpastas não existem).
            if (!entry.id && depth < 3) {
              await listPrefix(path, depth + 1);
              continue;
            }
            if (files.length >= MAX_FILES) {
              hitCap = true;
              return;
            }
            files.push({
              path,
              size: typeof entry.metadata?.size === "number" ? entry.metadata.size : null,
              updatedAt: entry.updated_at ?? entry.created_at ?? null,
            });
          }
          if (entries.length < PAGE_SIZE || hitCap) return;
          offset += PAGE_SIZE;
        }
      };

      await listPrefix("", 0);
      setTruncated(hitCap);
      setReport(buildBucketReport(files, mappings));
    } catch (e: any) {
      const message = e?.message ?? "Erro ao listar o bucket";
      setError(message);
      setReport(null);
      toast.error(`Relatório do bucket: ${message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <HardDrive className="h-4 w-4 text-primary" /> Bucket de logos
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 gap-2"
          onClick={run}
          disabled={busy}
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {busy ? "Listando…" : "Relatório de arquivos não usados"}
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Somente leitura: mostra uploads que nenhum canal referencia mais
        (logo substituída continua no bucket). Nada é apagado aqui.
      </p>
      {error && (
        <p className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          Não foi possível listar o bucket com a sessão atual: {error}. Sem a
          listagem não dá para afirmar quais arquivos estão sobrando.
        </p>
      )}
      {report && (
        <div className="space-y-2 text-sm">
          <p>
            <strong>{report.totalFiles}</strong> arquivo(s) · {formatBytes(report.totalSize)} no total ·{" "}
            <strong>{report.referencedFiles}</strong> em uso ·{" "}
            <strong className={report.unreferenced.length ? "text-amber-200" : "text-emerald-200"}>
              {report.unreferenced.length} não referenciado(s)
            </strong>{" "}
            ({formatBytes(report.unreferencedSize)})
            {truncated && <> · listagem cortada em {MAX_FILES} arquivos</>}
          </p>
          {report.unreferenced.length === 0 ? (
            <p className="text-emerald-200">Nenhum arquivo sobrando. ✓</p>
          ) : (
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded border border-border/40 bg-card/30 p-2 text-xs">
              {report.unreferenced.map((f) => (
                <li key={f.path} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-mono" title={f.path}>{f.path}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatBytes(f.size)}
                    {f.updatedAt && <> · {f.updatedAt.slice(0, 10)}</>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
