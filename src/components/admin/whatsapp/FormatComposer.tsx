import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Copy, Check, MessageCircle, RotateCcw, AlertTriangle, Link2, Pencil, Eye, Megaphone } from "lucide-react";
import { toast } from "sonner";
import type { DailyGame } from "@/hooks/useDailyGames";
import { useActiveMovies } from "@/hooks/useMovies";
import { useActiveSeries } from "@/hooks/useSeries";
import { useActiveNewsReleases } from "@/hooks/useNewsReleases";
import { useChannelMappings } from "@/hooks/useChannelMappings";
import { normalizeChannelList } from "@/lib/channelResolver";
import { buildDeepLink, TAB_SLUGS } from "@/lib/utils";
import { trackShare, type ShareProps } from "@/lib/analytics";
import { safeCopy } from "@/lib/whatsappText";
import {
  WPP_FORMATS, getFormatMeta, type WppFormatId, type WppMessageResult,
  buildFullMessage, buildShortMessage, buildLiveMessage, buildUpcomingMessage, buildContentMessage,
} from "@/lib/whatsappFormats";
import { consumeDivulgarPrefill, type DivulgarPrefill } from "./readyTexts";

const MESSAGE_LOG_MAX = 2500;

/**
 * Edição manual amarrada a (data + formato + versão do texto gerado).
 *
 * Antes as edições eram chaveadas só pelo formato: editar a "Completa" de
 * hoje e trocar para amanhã mostrava/enviava a lista de HOJE. Agora cada
 * data+formato tem a sua própria edição, e `baseHash` guarda a versão do
 * texto gerado no momento da primeira edição — se a programação mudar
 * depois, o texto gerado atual difere da base e o admin é avisado.
 */
export interface WppManualEdit {
  text: string;
  /** Hash do texto gerado quando a edição começou. */
  baseHash: string;
}

export type WppManualEdits = Record<string, WppManualEdit>;

export const wppEditKey = (dateStr: string, formatId: WppFormatId): string =>
  `${dateStr}|${formatId}`;

/** Hash simples (djb2) só para detectar mudança do texto gerado. */
export const hashWppText = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
};

/**
 * Registra a edição de uma data+formato. A base (`baseHash`) é a da
 * PRIMEIRA edição daquela chave e não é atualizada a cada tecla — senão
 * uma mudança da programação durante a edição seria absorvida em silêncio.
 */
export const applyWppEdit = (
  edits: WppManualEdits,
  dateStr: string,
  formatId: WppFormatId,
  text: string,
  generatedText: string,
): WppManualEdits => {
  const key = wppEditKey(dateStr, formatId);
  const existing = edits[key];
  return {
    ...edits,
    [key]: { text, baseHash: existing?.baseHash ?? hashWppText(generatedText) },
  };
};

export const removeWppEdit = (
  edits: WppManualEdits,
  dateStr: string,
  formatId: WppFormatId,
): WppManualEdits => {
  const next = { ...edits };
  delete next[wppEditKey(dateStr, formatId)];
  return next;
};

export interface WppEditState {
  /** Texto editado DESTA data+formato (undefined = sem edição própria). */
  editedText: string | undefined;
  isEdited: boolean;
  /** O texto gerado atual difere do gerado quando a edição foi feita. */
  programmingChanged: boolean;
}

export const getWppEditState = (
  edits: WppManualEdits,
  dateStr: string,
  formatId: WppFormatId,
  generatedText: string,
): WppEditState => {
  const edit = edits[wppEditKey(dateStr, formatId)];
  if (!edit) return { editedText: undefined, isEdited: false, programmingChanged: false };
  return {
    editedText: edit.text,
    isEdited: edit.text !== generatedText,
    programmingChanged: edit.baseHash !== hashWppText(generatedText),
  };
};

/**
 * Avisos exibidos na confirmação de copiar/enviar. Data diferente de hoje
 * sempre avisa (passada ou futura): preparar a de amanhã é legítimo, mas
 * nunca pode ir como se fosse a de hoje sem o admin confirmar.
 */
export const buildWppShareWarnings = (args: {
  dateStr: string;
  todayStr: string;
  isContent: boolean;
  isEdited: boolean;
  programmingChanged: boolean;
}): string[] => {
  const warnings: string[] = [];
  if (args.programmingChanged) {
    warnings.push(
      "A programação mudou desde a edição — o texto gerado atual é diferente do que você editou. Confira se a edição ainda está atualizada.",
    );
  }
  if (args.isEdited) {
    warnings.push("Mensagem editada manualmente — difere do texto gerado a partir da programação.");
  }
  if (!args.isContent && args.dateStr !== args.todayStr) {
    const [, m, d] = args.dateStr.split("-");
    warnings.push(
      args.dateStr < args.todayStr
        ? `Esta mensagem é da programação de ${d}/${m}, uma data que já passou — não é a de hoje.`
        : `Esta mensagem é da programação de ${d}/${m} (data futura), não a de hoje.`,
    );
  }
  return warnings;
};

/** Abre o WhatsApp com a mensagem preenchida (o admin decide enviar). */
export const openWhatsApp = async (text: string, share: ShareProps) => {
  trackShare(share);
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (win && !win.closed) return;
  const copied = await safeCopy(text);
  if (copied) {
    toast.success("Popup bloqueado. Mensagem copiada — cole no WhatsApp.", {
      action: { label: "Abrir WhatsApp", onClick: () => { window.location.href = url; } },
      duration: 6000,
    });
  } else {
    toast.error("Popup bloqueado e não foi possível copiar. Permita pop-ups para enviar.");
  }
};

/** Prévia com cara de balão do WhatsApp. */
export const WhatsAppBubble = ({ text, className = "" }: { text: string; className?: string }) => (
  <div className={`rounded-xl bg-[hsl(160,20%,9%)] border border-white/[0.06] p-3 sm:p-4 ${className}`} aria-label="Prévia da mensagem">
    <div className="relative max-w-[92%] sm:max-w-[78%] rounded-2xl rounded-tl-sm bg-[hsl(150,45%,14%)] border border-[hsl(150,45%,22%)] px-3 py-2 shadow-lg">
      <pre className="font-sans text-[12.5px] sm:text-[13px] text-foreground/95 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
        {text || <span className="text-muted-foreground italic">Mensagem vazia</span>}
      </pre>
      <span className="block text-right text-[9px] text-muted-foreground/70 mt-1">agora ✓✓</span>
    </div>
  </div>
);

interface Props {
  games: DailyGame[] | undefined;
  gamesLoading: boolean;
  dateStr: string;
  todayStr: string;
  siteUrl: string;
}

export const FormatComposer = ({ games, gamesLoading, dateStr, todayStr, siteUrl }: Props) => {
  const [formatId, setFormatId] = useState<WppFormatId>("completa");
  const [upcomingLimit, setUpcomingLimit] = useState(5);
  // Edições chaveadas por data+formato (ver wppEditKey): trocar de dia ou
  // de formato nunca reaproveita a edição de outro dia/formato.
  const [edits, setEdits] = useState<WppManualEdits>({});
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  // Ação aguardando confirmação por causa dos avisos (editado/data/etc.).
  const [pendingAction, setPendingAction] = useState<"copy" | "send" | null>(null);
  // Prefill vindo de Admin › Novidades ("Divulgar"): texto de UMA novidade
  // para revisar/editar e enviar manualmente. Uso único (sessionStorage é
  // apagado na leitura) e fora do mapa de edições por data+formato, para
  // não disparar o aviso "programação mudou" quando o catálogo carregar.
  const [divulgar, setDivulgar] = useState<DivulgarPrefill | null>(null);
  useEffect(() => {
    try {
      const prefill = consumeDivulgarPrefill(window.sessionStorage);
      if (prefill) {
        setDivulgar(prefill);
        setFormatId("filmes-series");
        document.getElementById("wpp-composer")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      }
    } catch { /* storage indisponível: segue sem prefill */ }
    // Só na montagem: o handoff é consumido uma vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const meta = getFormatMeta(formatId);
  const isContent = formatId === "filmes-series";

  const { data: mappings } = useChannelMappings();
  const { data: movies } = useActiveMovies();
  const { data: series } = useActiveSeries();
  const { data: news } = useActiveNewsReleases();

  // Canais já normalizados (mesma regra do público).
  const normalizedGames = useMemo(
    () => (games ?? []).map((g) => ({ ...g, channels: normalizeChannelList(g.channels, mappings ?? null) })),
    [games, mappings],
  );

  const link = useMemo(() => {
    try {
      const base = buildDeepLink(siteUrl, meta.tab, { short: true, content: meta.utmContent });
      if (meta.tab === "schedule" && dateStr !== todayStr) return `${base}${base.includes("?") ? "&" : "?"}date=${dateStr}`;
      return base;
    } catch {
      // Se o link rastreado falhar, usa o link público normal.
      return `${siteUrl.replace(/\/$/, "")}/${TAB_SLUGS[meta.tab]}`;
    }
  }, [siteUrl, meta, dateStr, todayStr]);

  const result: WppMessageResult = useMemo(() => {
    const opts = { dateStr, link, todayStr };
    switch (formatId) {
      case "curta": return buildShortMessage(normalizedGames, opts);
      case "ao-vivo": return buildLiveMessage(normalizedGames, opts);
      case "proximos": return buildUpcomingMessage(normalizedGames, { ...opts, limit: upcomingLimit });
      case "filmes-series": return buildContentMessage(
        { movies: movies ?? [], series: series ?? [], news: news ?? [] },
        { link },
      );
      default: return buildFullMessage(normalizedGames, opts);
    }
  }, [formatId, normalizedGames, dateStr, link, todayStr, upcomingLimit, movies, series, news]);

  const editState = getWppEditState(edits, dateStr, formatId, result.text);
  const edited = editState.editedText;
  // Durante o carregamento de outra data o texto gerado ainda é provisório:
  // não acusar "programação mudou" nem "editado" com base nele.
  const provisional = gamesLoading && !isContent;
  const isEdited = editState.isEdited && !provisional;
  const programmingChanged = editState.programmingChanged && !provisional;
  const finalText = (divulgar
    ? divulgar.text.replace(/\{LINK\}/g, link)
    : edited ?? result.text).trim();
  const canShare = finalText.length > 0 && !gamesLoading;
  const shareWarnings = [
    ...(divulgar
      ? [`Texto pré-preenchido a partir da novidade "${divulgar.title}" — confira o texto e o link antes de compartilhar. Nada foi enviado automaticamente.`]
      : []),
    ...buildWppShareWarnings({ dateStr, todayStr, isContent, isEdited, programmingChanged }),
  ];

  // Ao trocar de data/formato o modo de edição fecha para mostrar a prévia nova.
  useEffect(() => { setEditing(false); }, [formatId, dateStr]);
  // Confirmação pendente vale só para o texto/avisos que foram mostrados.
  useEffect(() => { setPendingAction(null); }, [formatId, dateStr, finalText]);

  const shareMeta = (action: ShareProps["action"]): ShareProps => ({
    surface: "admin-whatsapp-format",
    tab: meta.tab,
    utm_campaign: `share-${TAB_SLUGS[meta.tab]}`,
    utm_content: meta.utmContent,
    action,
    format: formatId,
    date: isContent ? null : dateStr,
    game_count: divulgar ? 0 : result.count,
    edited: isEdited || !!divulgar,
    message: finalText.slice(0, MESSAGE_LOG_MAX),
  });

  const doCopy = async () => {
    if (!canShare) return;
    const ok = await safeCopy(finalText);
    if (!ok) { toast.error("Não foi possível copiar. Selecione e copie manualmente."); return; }
    trackShare(shareMeta("copy"));
    setCopied(true);
    toast.success("Mensagem copiada!");
    setTimeout(() => setCopied(false), 2000);
  };

  const doSend = () => { if (canShare) void openWhatsApp(finalText, shareMeta("open")); };

  // Com avisos (editado, programação mudou, data ≠ hoje) o primeiro clique
  // mostra a confirmação com os avisos; só o "mesmo assim" executa.
  const onCopy = () => {
    if (!canShare) return;
    if (shareWarnings.length > 0 && pendingAction !== "copy") { setPendingAction("copy"); return; }
    setPendingAction(null);
    void doCopy();
  };
  const onSend = () => {
    if (!canShare) return;
    if (shareWarnings.length > 0 && pendingAction !== "send") { setPendingAction("send"); return; }
    setPendingAction(null);
    doSend();
  };

  const onRestore = () => {
    setEdits((e) => removeWppEdit(e, dateStr, formatId));
    setDivulgar(null);
    toast.success("Texto padrão restaurado.");
  };

  const [, m, d] = dateStr.split("-");

  return (
    <section id="wpp-composer" className="glass-panel rounded-xl p-3 sm:p-4 space-y-3 min-w-0 scroll-mt-24" aria-labelledby="wpp-format-title">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 id="wpp-format-title" className="text-sm font-bold text-foreground">Mensagem pronta</h3>
        <span className="text-[10px] text-muted-foreground">
          {isContent ? "Catálogo atual" : `Programação de ${d}/${m}`}
          {!isContent && !gamesLoading && ` · ${result.count} ${result.count === 1 ? "jogo" : "jogos"} na mensagem`}
          {divulgar && (
            <span className="ml-1.5 px-1.5 py-0.5 rounded border border-primary/30 bg-primary/10 text-primary font-bold">
              divulgação pré-preenchida
            </span>
          )}
          {isEdited && !divulgar && (
            <span className="ml-1.5 px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-200 font-bold">
              editado manualmente
            </span>
          )}
        </span>
      </div>

      {/* Seletor de formato */}
      <div role="radiogroup" aria-label="Formato da mensagem" className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-1 px-1 pb-0.5">
        {WPP_FORMATS.map((f) => {
          const active = f.id === formatId;
          return (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={f.description}
              onClick={() => { setDivulgar(null); setFormatId(f.id); }}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors min-h-11 ${
                active
                  ? "bg-primary/20 border-primary/40 text-primary"
                  : "border-white/[0.08] text-muted-foreground hover:text-foreground hover:border-white/[0.18]"
              }`}
            >
              <span aria-hidden>{f.emoji}</span> {f.label}
            </button>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground -mt-1">{meta.description}.</p>

      {formatId === "proximos" && (
        <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
          Quantidade de próximos jogos
          <Input
            type="number"
            min={1}
            max={20}
            value={upcomingLimit}
            onChange={(e) => setUpcomingLimit(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
            className="h-9 w-20 text-xs glass-panel border-white/[0.08]"
            aria-label="Quantidade de próximos jogos"
          />
        </label>
      )}

      {/* Prefill de Novidades ("Divulgar") */}
      {divulgar && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2" aria-live="polite">
          <p className="text-[11px] text-foreground flex items-start gap-1.5">
            <Megaphone className="h-3.5 w-3.5 shrink-0 mt-px text-primary" aria-hidden />
            <span>
              Texto de divulgação de <strong>{divulgar.title}</strong> pré-preenchido a partir de
              Novidades. Revise, edite se quiser e envie manualmente — nada foi enviado automaticamente.
              {" "}Use {"{LINK}"} onde o link rastreado deve entrar.
            </span>
          </p>
        </div>
      )}

      {/* Avisos */}
      {result.warnings.length > 0 && !divulgar && (
        <ul className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2 space-y-0.5" aria-live="polite">
          {result.warnings.map((w) => (
            <li key={w} className="text-[11px] text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" aria-hidden /> {w}
            </li>
          ))}
        </ul>
      )}

      {/* Edição manual desta data+formato / programação mudou desde a edição */}
      {(isEdited || programmingChanged) && !divulgar && (
        <div
          className={`rounded-lg border p-2 space-y-0.5 ${programmingChanged ? "border-rose-500/30 bg-rose-500/5" : "border-amber-500/20 bg-amber-500/5"}`}
          aria-live="polite"
        >
          {programmingChanged && (
            <p className="text-[11px] font-bold text-rose-200 flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" aria-hidden />
              Editado, mas a programação mudou desde a edição — o texto gerado atual é diferente do que você editou. Confira ou restaure o padrão.
            </p>
          )}
          {isEdited && !programmingChanged && (
            <p className="text-[11px] text-amber-200 flex items-start gap-1.5">
              <Pencil className="h-3.5 w-3.5 shrink-0 mt-px" aria-hidden />
              Mensagem editada manualmente para {isContent ? "o catálogo" : `${d}/${m}`} ({meta.label}) — vale só para esta data e formato.
            </p>
          )}
        </div>
      )}

      {/* Prévia / edição */}
      {gamesLoading && !isContent ? (
        <div className="h-40 rounded-xl shimmer" aria-busy="true" aria-label="Carregando jogos" />
      ) : editing ? (
        <div className="space-y-1">
          <label htmlFor="wpp-format-edit" className="text-[11px] font-semibold text-foreground">Editar mensagem</label>
          <Textarea
            id="wpp-format-edit"
            value={divulgar ? divulgar.text : edited ?? result.text}
            onChange={(e) => {
              const text = e.target.value.slice(0, 4096);
              if (divulgar) setDivulgar({ ...divulgar, text });
              else setEdits((prev) => applyWppEdit(prev, dateStr, formatId, text, result.text));
            }}
            maxLength={4096}
            className="text-xs min-h-[220px] bg-background/50 border-border/30 font-mono"
          />
          <p className="text-[10px] text-muted-foreground/60">{finalText.length} caracteres · *negrito* funciona no WhatsApp</p>
        </div>
      ) : (
        <WhatsAppBubble text={finalText} className="max-h-[420px] overflow-y-auto" />
      )}

      {/* Link rastreado */}
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground min-w-0">
        <Link2 className="h-3 w-3 shrink-0 text-primary" aria-hidden />
        <span className="shrink-0">Link:</span>
        <code className="truncate bg-background/50 rounded px-1.5 py-0.5" title={link}>{link}</code>
        <span className="shrink-0 text-primary font-bold" title={`utm_content=${meta.utmContent}`}>● rastreado</span>
      </div>

      {/* Confirmação com avisos antes de copiar/enviar */}
      {pendingAction && shareWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2" role="alertdialog" aria-label="Confirmar antes de compartilhar">
          <p className="text-[11px] font-bold text-amber-200 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Confira antes de {pendingAction === "copy" ? "copiar" : "enviar"}:
          </p>
          <ul className="space-y-0.5">
            {shareWarnings.map((w) => (
              <li key={w} className="text-[11px] text-amber-100/90">• {w}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={pendingAction === "copy" ? onCopy : onSend}
              className="gap-1.5 text-xs min-h-[44px] bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-500/40"
            >
              {pendingAction === "copy" ? "Copiar mesmo assim" : "Enviar mesmo assim"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPendingAction(null)} className="text-xs min-h-[44px]">
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {/* Ações */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setEditing((v) => !v)}
          className="gap-1.5 text-xs min-h-[44px]"
          aria-pressed={editing}
          aria-label={editing ? "Ver prévia da mensagem" : "Editar mensagem antes de enviar"}
        >
          {editing ? <Eye className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
          {editing ? "Prévia" : "Editar"}
        </Button>
        {(isEdited || divulgar) && (
          <Button size="sm" variant="ghost" onClick={onRestore} className="gap-1.5 text-xs min-h-[44px]" aria-label="Restaurar texto padrão">
            <RotateCcw className="h-3.5 w-3.5" /> Restaurar padrão
          </Button>
        )}
        <div className="flex gap-2 w-full sm:w-auto sm:ml-auto">
          <Button
            size="sm"
            variant="outline"
            onClick={onCopy}
            disabled={!canShare}
            className="flex-1 gap-1.5 text-xs min-h-[44px]"
            aria-label={`Copiar mensagem ${meta.label}`}
          >
            {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
          <Button
            size="sm"
            onClick={onSend}
            disabled={!canShare}
            className="flex-1 gap-1.5 text-xs bg-[hsl(142,70%,38%)] hover:bg-[hsl(142,70%,32%)] text-white min-h-[44px]"
            aria-label={`Enviar mensagem ${meta.label} no WhatsApp`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Enviar no WhatsApp
          </Button>
        </div>
      </div>
    </section>
  );
};
