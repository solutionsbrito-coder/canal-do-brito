import { useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Download, Upload, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import {
  CHANNEL_MAPPINGS_QK,
  CHANNEL_ALIASES_QK,
  type ChannelMapping,
  type ChannelAlias,
} from "@/hooks/useChannelMappings";
import { normalizeChannelName } from "@/components/public/channelLogos";
import {
  buildChannelBackup,
  backupToMappingRows,
  parseChannelBackup,
  computeChannelBackupDiff,
  type ChannelBackupShape,
  type ChannelBackupDiff,
} from "@/lib/channelBackup";

type BackupShape = ChannelBackupShape;

const FILENAME = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `canais-logos-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
};

export function ChannelMappingsBackup() {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const [pending, setPending] = useState<{
    backup: BackupShape;
    diff: ChannelBackupDiff;
  } | null>(null);

  const handleExport = async () => {
    setBusy("export");
    try {
      const [{ data: mappings, error: mErr }, { data: aliases, error: aErr }] = await Promise.all([
        supabase.from("channel_logo_mappings").select("*").order("sort_order").order("name"),
        supabase.from("channel_aliases").select("*"),
      ]);
      if (mErr) throw mErr;
      if (aErr) throw aErr;

      const payload = buildChannelBackup(
        (mappings ?? []) as ChannelMapping[],
        (aliases ?? []) as ChannelAlias[],
      );

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = FILENAME();
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Backup exportado: ${payload.mappings.length} canais, ${payload.aliases.length} aliases`);
    } catch (e: any) {
      toast.error(e?.message ?? "Erro ao exportar");
    } finally {
      setBusy(null);
    }
  };

  const handleFile = async (file: File) => {
    setBusy("import");
    try {
      const text = await file.text();
      const backup = parseChannelBackup(text);
      // Diff contra o cadastro ATUAL antes de qualquer escrita: o dono
      // confirma vendo novos/alterados/iguais. Cancelar não toca em nada.
      const [{ data: mappings, error: mErr }, { data: aliases, error: aErr }] = await Promise.all([
        supabase.from("channel_logo_mappings").select("*"),
        supabase.from("channel_aliases").select("*"),
      ]);
      if (mErr) throw mErr;
      if (aErr) throw aErr;
      const diff = computeChannelBackupDiff(
        backup,
        (mappings ?? []) as ChannelMapping[],
        (aliases ?? []) as ChannelAlias[],
      );
      setPending({ backup, diff });
    } catch (e: any) {
      toast.error(e?.message ?? "Arquivo inválido");
    } finally {
      setBusy(null);
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    setBusy("import");
    try {
      const { backup } = pending;

      // 1) Upsert mappings by name_normalized (inclui tipo/cor quando o
      // backup os traz; backup antigo omite as chaves e preserva os atuais)
      const mappingPayload = backupToMappingRows(backup);

      if (mappingPayload.length) {
        const { error } = await supabase
          .from("channel_logo_mappings")
          .upsert(mappingPayload, { onConflict: "name_normalized" });
        if (error) throw error;
      }

      // 2) Resolve mapping_id by name_normalized
      const norms = Array.from(new Set(mappingPayload.map((m) => m.name_normalized)));
      const { data: refreshed, error: rErr } = await supabase
        .from("channel_logo_mappings")
        .select("id, name_normalized")
        .in("name_normalized", norms);
      if (rErr) throw rErr;
      const idByNorm = new Map<string, string>(
        (refreshed ?? []).map((r: any) => [r.name_normalized as string, r.id as string])
      );

      // 3) Upsert aliases (skip ones whose mapping wasn't found / collisions).
      // Deduplica dentro do próprio arquivo: apelido repetido derrubava o
      // insert inteiro por violação de unicidade.
      const aliasByNorm = new Map<string, { mapping_id: string; alias: string; alias_normalized: string }>();
      for (const a of backup.aliases) {
        const mappingId = idByNorm.get(a.mapping_name_normalized);
        if (!mappingId || !a.alias) continue;
        const aliasNorm = normalizeChannelName(a.alias);
        if (!aliasNorm || aliasByNorm.has(aliasNorm)) continue;
        aliasByNorm.set(aliasNorm, {
          mapping_id: mappingId,
          alias: a.alias,
          alias_normalized: aliasNorm,
        });
      }
      const aliasRows = Array.from(aliasByNorm.values());

      let aliasInserted = 0;
      if (aliasRows.length) {
        // Insert ignoring duplicates one-by-one to avoid full failure on collisions
        const { data: existingAliases } = await supabase
          .from("channel_aliases")
          .select("alias_normalized");
        const existing = new Set((existingAliases ?? []).map((a: any) => a.alias_normalized));
        const toInsert = aliasRows.filter((a) => !existing.has(a.alias_normalized));
        if (toInsert.length) {
          const { error } = await supabase.from("channel_aliases").insert(toInsert);
          if (error) throw error;
          aliasInserted = toInsert.length;
        }
      }

      qc.invalidateQueries({ queryKey: ["channel_logo_mappings_admin"] });
      qc.invalidateQueries({ queryKey: CHANNEL_MAPPINGS_QK, refetchType: "active" });
      qc.invalidateQueries({ queryKey: CHANNEL_ALIASES_QK });
      qc.invalidateQueries({ queryKey: ["discovered-channels"] });

      toast.success(
        `Importado: ${mappingPayload.length} mapeamentos, ${aliasInserted} aliases novos`
      );
      setPending(null);
    } catch (e: any) {
      // O diálogo continua aberto para o dono ver o erro e decidir;
      // nada é fechado em silêncio como se tivesse dado certo.
      toast.error(e?.message ?? "Erro ao importar");
    } finally {
      setBusy(null);
    }
  };

  const summary = pending?.diff.summary;
  const nothingToApply =
    !!summary &&
    summary.newMappings === 0 &&
    summary.changedMappings === 0 &&
    summary.newAliases === 0;
  const changedEntries = pending?.diff.entries.filter((e) => e.status === "changed") ?? [];
  const newEntries = pending?.diff.entries.filter((e) => e.status === "new") ?? [];

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={handleExport}
        disabled={busy !== null}
        className="gap-2 flex-1 sm:flex-none min-h-11"
        aria-label="Exportar mapeamentos como JSON"
      >
        {busy === "export" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" />
        )}
        Exportar
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => inputRef.current?.click()}
        disabled={busy !== null}
        className="gap-2 flex-1 sm:flex-none min-h-11"
        aria-label="Importar mapeamentos de JSON"
      >
        {busy === "import" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Upload className="h-4 w-4" />
        )}
        Importar
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
          e.target.value = "";
        }}
      />

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && busy !== "import" && setPending(null)}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Revisar importação</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm">
                {summary && (
                  <>
                    <div className="flex flex-wrap gap-1.5" aria-label="Resumo do diff">
                      <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-100">
                        {summary.newMappings} novo{summary.newMappings === 1 ? "" : "s"}
                      </span>
                      <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-100">
                        {summary.changedMappings} alterado{summary.changedMappings === 1 ? "" : "s"}
                      </span>
                      <span className="rounded-full border border-border/50 bg-card/40 px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                        {summary.sameMappings} igual{summary.sameMappings === 1 ? "" : "is"}
                      </span>
                      <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-100">
                        {summary.newAliases} apelido{summary.newAliases === 1 ? "" : "s"} novo{summary.newAliases === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {summary.existingAliases > 0 && (
                        <>{summary.existingAliases} apelido(s) já existem e serão mantidos. </>
                      )}
                      {summary.skippedAliases > 0 && (
                        <>{summary.skippedAliases} apelido(s) apontam para canal fora do arquivo e serão ignorados. </>
                      )}
                      {summary.untouchedMappings > 0 && (
                        <>{summary.untouchedMappings} canal(is) atuais fora do arquivo ficam como estão — importar não apaga nada.</>
                      )}
                    </p>
                    {nothingToApply && (
                      <p className="font-semibold text-emerald-200">
                        O arquivo é igual ao cadastro atual: nada a aplicar.
                      </p>
                    )}
                  </>
                )}

                {newEntries.length > 0 && (
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">Canais novos</p>
                    <p className="text-xs text-muted-foreground">{newEntries.map((e) => e.name).join(", ")}</p>
                  </div>
                )}

                {changedEntries.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      O que muda nos canais existentes
                    </p>
                    <ul className="max-h-56 space-y-2 overflow-y-auto rounded border border-border/40 bg-card/30 p-2 text-xs">
                      {changedEntries.map((e) => (
                        <li key={e.nameNormalized}>
                          <span className="font-semibold text-foreground">{e.name}</span>
                          <ul className="mt-0.5 space-y-0.5 text-muted-foreground">
                            {e.changes.map((c) => (
                              <li key={c.field}>
                                {c.label}: <span className="line-through opacity-70">{c.from}</span>
                                {" → "}
                                <span className="text-foreground">{c.to}</span>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(pending?.diff.newAliasNames.length ?? 0) > 0 && (
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-sky-300">Apelidos novos</p>
                    <p className="text-xs text-muted-foreground">{pending!.diff.newAliasNames.join(", ")}</p>
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <AlertDialogCancel className="min-h-11" disabled={busy === "import"}>
              Cancelar (não altera nada)
            </AlertDialogCancel>
            <Button
              onClick={confirmImport}
              disabled={busy === "import" || nothingToApply}
              className="min-h-11"
            >
              {busy === "import" ? "Importando…" : "Aplicar importação"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
