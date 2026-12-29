import { useState } from "react";
import { Bell, BellRing, CalendarPlus, Check, MoreHorizontal, Plus, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { DailyGame } from "@/hooks/useDailyGames";
import { usePushSubscription } from "@/hooks/usePushSubscription";
import { useRemindedGames } from "@/hooks/useRemindedGames";
import { useMeuCanal } from "@/hooks/useMeuCanal";
import {
  isCompetitionFollowed,
  isTeamFollowed,
  toggleFollowCompetition,
  toggleFollowTeam,
  type MeuCanalPrefs,
} from "@/lib/meuCanal";
import { getMinutesUntilStart, isGameCurrentlyLive, type SportType } from "@/lib/gameUtils";
import {
  getLateBellMinutes,
  showLateGameNotification,
} from "@/lib/lateGameNotification";
import { detectedSport } from "@/components/agenda/public/highlightsCuration";
import { downloadGameIcs } from "@/lib/ics";
import {
  NotificationPermissionDialogs,
  type NotificationDialogKind,
} from "@/components/public/NotificationPermissionDialogs";
import { renderGameSharePng, shareImage } from "@/lib/shareCard";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { loadSegmentEnabled, saveSegmentEnabled, syncSegmentPreferences } from "@/lib/segmentPush";
import { markInstallEngaged } from "@/lib/installPrompt";
import { supabase } from "@/integrations/supabase/client";

interface GameActionsProps {
  game: DailyGame;
  /** Seguir time/esporte: falso na prévia do admin, para não gravar follows de teste. */
  showFollow?: boolean;
}

/**
 * Ações públicas de UM jogo, todas SEM login:
 * - Sino "Me avise 15 min antes": usa o push anônimo já existente
 *   (inscrição por endpoint, RPCs add/remove_push_game_id). A Edge
 *   Function send-push-notifications já dispara ~15 min antes.
 *   Exige chave VAPID configurada em settings; sem ela, o sino avisa
 *   e não marca nada.
 * - "Adicionar à agenda": baixa um .ics do jogo (calendário do visitante).
 * - "Seguir": grava o follow só neste dispositivo (localStorage).
 *
 * Sino e ICS aparecem só para jogos que ainda vão começar. Jogos ao
 * vivo ou encerrados não têm o que lembrar/adicionar.
 *
 * Ajuda de permissão do sino (não voltar ao erro genérico):
 * - Permissão "default": antes do pedido do sistema, um aviso do
 *   próprio site explica o que vai acontecer, para o visitante não
 *   negar no susto. Só o botão "Permitir" do aviso chama o pedido.
 * - Permissão "denied": o sistema não pergunta outra vez, então o
 *   sino NÃO chama requestPermission de novo — abre o diálogo de
 *   ajuda com o passo a passo do contexto (PWA Android, Chrome,
 *   iPhone ou outro), botão "Tentar de novo" (releitura da permissão)
 *   e a alternativa .ics, que não precisa de permissão.
 * - Outras causas (sem VAPID, sem suporte, erro de inscrição ou de
 *   banco) têm mensagens próprias e honestas — nunca "verifique se
 *   as notificações estão liberadas" quando a permissão não é o
 *   problema.
 * - Sino tardio (A4): se faltam menos de 13 min para o jogo, o tick
 *   de 15 min já passou e um lembrete no servidor seria morto. O
 *   sino então NÃO grava nada no servidor: mostra na hora uma
 *   notificação local via service worker ("Começa em X min!") e
 *   avisa em toast o que aconteceu. O sino não fica marcado como
 *   lembrete ativo. A partir de 13 min, o fluxo normal de 15 min
 *   via servidor continua inalterado.
 */
export const GameActions = ({ game, showFollow = true }: GameActionsProps) => {
  const {
    addGameReminderWithReason,
    removeGameReminder,
    subscribeDevice,
    isSupported: pushSupported,
    permission,
    refreshPermission,
    settingsLoading,
  } = usePushSubscription();
  const { reminded, markReminded, unmarkReminded } = useRemindedGames();
  const { prefs, toggleTeam, toggleCompetition } = useMeuCanal();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<NotificationDialogKind | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  const sport = detectedSport(game);
  const minutesUntil = getMinutesUntilStart(game.game_time, game.date);
  const live = isGameCurrentlyLive(game.game_time, game.date, sport as SportType);
  const upcoming = !live && minutesUntil !== null && minutesUntil > 0;
  const isReminded = reminded.has(game.id);
  // A4 — sino tardio: o servidor só dispara no tick de 15 min antes
  // (janela de 13–17 min). Abaixo de 13 min não há tick futuro que
  // enviaria o aviso, então o sino não deve criar um lembrete morto.
  // Regra e formato do aviso local vivem em lateGameNotification.ts,
  // compartilhados com o sino compacto da agenda.
  const isLateBell = getLateBellMinutes(game) !== null;

  // A4 — aviso imediato, sem tocar no servidor: notificação local via
  // service worker, com o mesmo formato do push normal. Não marca o
  // sino como lembrete (não há nada agendado no servidor) e não chama
  // nenhum RPC de vínculo.
  const attemptLateNotification = async () => {
    setBusy(true);
    try {
      // Permissão: espelha o fluxo do sino — se ainda não foi decidida,
      // pede agora; se negada, abre a ajuda em vez de prometer aviso.
      let current = refreshPermission ? refreshPermission() : permission;
      if (current === "default" && typeof Notification !== "undefined") {
        current = await Notification.requestPermission();
      }
      if (current === "denied") {
        setDialog("help-denied");
        return;
      }
      if (current !== "granted") return; // usuário dispensou o pedido
      if (!("serviceWorker" in navigator)) {
        toast.error("Este navegador não suporta notificações push. Use a agenda (.ics) abaixo.");
        return;
      }
      const minutes = minutesUntil as number;
      const shown = await showLateGameNotification(game, minutes);
      if (!shown) {
        toast.error("Não foi possível mostrar o aviso na hora. Tente de novo em instantes.");
        return;
      }
      // Aviso honesto: explica que o aviso de 15 min já passou e que
      // nada ficou agendado — o usuário já recebeu o aviso agora.
      toast.success(
        `Aviso na hora: o jogo começa em ${minutes} min! O aviso de 15 min já tinha passado, então não criamos um lembrete.`
      );
    } catch {
      toast.error("Não foi possível mostrar o aviso na hora. Tente de novo em instantes.");
    } finally {
      setBusy(false);
    }
  };

  const attemptReminder = async () => {
    // A4: sino tardio não passa pelo fluxo de servidor — todos os
    // caminhos que chamam attemptReminder (sino com permissão
    // concedida, "Permitir" do aviso, "Tentar de novo" da ajuda)
    // caem aqui e ganham o aviso imediato.
    if (isLateBell) {
      await attemptLateNotification();
      return;
    }
    setBusy(true);
    try {
      const result = await addGameReminderWithReason(game.id);
      if (result.ok) {
        markReminded(game.id);
        markInstallEngaged();
        toast.success("Você será avisado 15 min antes!");
      } else if (result.reason === "permission-denied") {
        setDialog("help-denied");
      } else if (result.reason === "no-vapid") {
        toast.error("Lembretes indisponíveis no momento (configuração do site). Use “Adicionar à agenda”.");
      } else if (result.reason === "unsupported") {
        toast.error("Este navegador não suporta notificações push. Use a agenda (.ics) abaixo.");
      } else if (result.reason === "subscribe-error") {
        toast.error("Não foi possível concluir a inscrição de notificações. Tente de novo.");
      } else {
        toast.error("Não foi possível salvar o lembrete. Tente de novo em instantes.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBell = async () => {
    // Settings ainda carregando: o sino já está desabilitado nesse
    // estado; o guarda impede toques que escapem do disabled.
    if (busy || settingsLoading) return;
    if (!pushSupported) {
      toast.error("Este navegador não suporta notificações push. Use a agenda (.ics) abaixo.");
      return;
    }
    // Releitura fresca: o visitante pode ter liberado a permissão
    // nas configurações do aparelho desde a última visita.
    const current = refreshPermission ? refreshPermission() : permission;
    if (isReminded) {
      setBusy(true);
      try {
        // A3: só desmarca (local) e avisa quando a remoção for
        // confirmada pelo banco. Se falhar, o sino continua marcado
        // e o erro é honesto — desmarcar sem confirmação seria o
        // mesmo "sucesso falso" do acender.
        const removed = await removeGameReminder(game.id);
        if (removed) {
          unmarkReminded(game.id);
          toast.info("Lembrete removido.");
        } else {
          toast.error("Não foi possível remover o lembrete. Tente de novo em instantes.");
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    if (current === "denied") {
      // Não pedir de novo: o sistema não pergunta outra vez.
      setDialog("help-denied");
      return;
    }
    if (current === "default") {
      setDialog("pre-permission");
      return;
    }
    await attemptReminder();
  };

  const handleRetryFromHelp = async () => {
    const current = refreshPermission ? refreshPermission() : permission;
    if (current === "granted") {
      setDialog(null);
      await attemptReminder();
    } else if (current === "default") {
      setDialog("pre-permission");
    }
    // Ainda "denied": o diálogo fica aberto com o passo a passo.
  };

  // Seguir esporte saiu do card (repetia em todo jogo): fica no
  // cabeçalho da seção do esporte. Aqui seguem time e competição.
  type FollowTarget = {
    label: string;
    followed: boolean;
    nextPrefs: MeuCanalPrefs;
    toggle: () => void;
  };
  const followTargets: FollowTarget[] = [];
  if (showFollow) {
    followTargets.push({
      label: game.home_team,
      followed: isTeamFollowed(prefs, game.home_team),
      nextPrefs: toggleFollowTeam(prefs, game.home_team),
      toggle: () => toggleTeam(game.home_team),
    });
    if (game.away_team && game.away_team !== game.home_team) {
      followTargets.push({
        label: game.away_team,
        followed: isTeamFollowed(prefs, game.away_team),
        nextPrefs: toggleFollowTeam(prefs, game.away_team),
        toggle: () => toggleTeam(game.away_team),
      });
    }
    if (game.competition) {
      followTargets.push({
        label: game.competition,
        followed: isCompetitionFollowed(prefs, game.competition),
        nextPrefs: toggleFollowCompetition(prefs, game.competition),
        toggle: () => toggleCompetition(game.competition),
      });
    }
  }

  // Seguir ⇒ aviso: ao seguir algo novo com o aviso automático
  // desligado, oferece ativar na hora (opt-in claro, fácil de
  // desligar no Meu Canal). Com o aviso já ligado, o sync do
  // useMeuCanal atualiza o segmento sozinho.
  const enableSegment = async (nextPrefs: MeuCanalPrefs) => {
    const result = await subscribeDevice();
    if (!result.ok) {
      toast.error(
        result.reason === "permission-denied"
          ? "Permissão negada — libere nas configurações do site para usar o aviso automático."
          : "Não foi possível ativar o aviso automático.",
      );
      return;
    }
    saveSegmentEnabled(true);
    markInstallEngaged();
    // A inscrição pode ainda não estar no estado; busca a atual.
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await syncSegmentPreferences(sub.endpoint, nextPrefs, true, {
          upsertPreferences: async (args) => {
            await supabase.rpc("upsert_push_preferences", {
              _endpoint: args.endpoint,
              _teams: args.teams,
              _sports: args.sports,
              _competitions: args.competitions,
              _enabled: args.enabled,
            });
          },
        });
      }
    } catch {
      // Best-effort: o sync do Meu Canal reconcilia na próxima abertura.
    }
    toast.success("Aviso automático ativado — 15 min antes dos jogos do que você segue.");
  };

  const handleFollow = (target: FollowTarget) => {
    const wasFollowed = target.followed;
    target.toggle();
    if (!wasFollowed && !loadSegmentEnabled()) {
      toast(`Seguindo ${target.label}`, {
        description: "Quer aviso 15 min antes dos jogos? Sem sino em cada jogo.",
        action: {
          label: "Ativar aviso",
          onClick: () => void enableSegment(target.nextPrefs),
        },
      });
    }
  };

  // Compartilhar como imagem: mesmo fluxo/toasts do ShareCardButton,
  // mas como item do menu Radix (o menu fecha ao selecionar e o
  // resultado chega em toast, acima da BottomNav).
  const handleShareImage = async () => {
    if (shareBusy) return;
    setShareBusy(true);
    try {
      const blob = await renderGameSharePng({
        home_team: game.home_team,
        away_team: game.away_team || null,
        date: game.date,
        game_time: game.game_time,
        competition: game.competition,
        channelsText: (game.channels ?? []).join(" • "),
      });
      const how = await shareImage(blob, `canal-do-brito-${game.id}.png`);
      toast.success(
        how === "shared"
          ? "Imagem pronta para compartilhar!"
          : "Imagem baixada — compartilhe no WhatsApp ou Instagram.",
      );
    } catch (err) {
      // AbortError = o visitante fechou o menu de compartilhar: silêncio.
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast.error("Não foi possível gerar a imagem. Tente novamente.");
    } finally {
      setShareBusy(false);
    }
  };

  // focus:bg-white/10/focus:text-white sobrepõem o focus:bg-accent
  // padrão dos itens Radix (accent é claro demais sobre o fundo escuro).
  const menuItemClass =
    "flex w-full min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-[13px] font-semibold text-white/85 transition hover:bg-white/10 focus:bg-white/10 focus:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-60";

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      {upcoming && (
        <button
          type="button"
          onClick={handleBell}
          disabled={busy || settingsLoading}
          aria-label={busy ? "Verificando lembrete" : isReminded ? `Remover lembrete de ${game.home_team}` : `Me avise 15 min antes de ${game.home_team}`}
          aria-pressed={isReminded}
          className={`inline-flex items-center gap-1.5 min-h-11 px-3 rounded-full text-xs font-bold transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
            isReminded
              ? "bg-[#00ff87]/20 text-[#00ff87] border border-[#00ff87]/40"
              : "bg-white/[0.06] text-white/80 border border-white/10 hover:bg-white/10"
          }`}
        >
          {isReminded ? <BellRing className="h-4 w-4" aria-hidden /> : <Bell className="h-4 w-4" aria-hidden />}
          {/* C5 — enquanto o RPC (ou o aviso tardio local) não retorna,
              o sino mostra "Verificando..." em vez de acender na hora:
              acender antes da confirmação seria o "sucesso falso". */}
          {busy ? "Verificando..." : isReminded ? "Lembrete ativo" : settingsLoading ? "Carregando..." : "Me avise 15 min antes"}
        </button>
      )}

      {/* Ações secundárias no menu ⋯: a fileira inteira em todo card
          pesava numa lista de 60 jogos. O sino (ação de valor) fica
          visível; agenda, imagem e seguir vão para o menu. */}
      {/* Menu Radix em Portal: abre inteiro mesmo em jogo ao vivo/
          encerrado (sem sino, o ⋯ fica à esquerda do card) — o menu
          manual absolute era cortado pelo overflow-hidden do card e
          ficava sob a barra fixa (z-30 < z-40/z-50). align="start"
          ancora no botão; a colisão do Radix desloca na borda direita. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Mais ações para ${game.home_team}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white/80 transition hover:bg-white/10 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          collisionPadding={8}
          sideOffset={6}
          aria-label={`Ações para ${game.home_team}`}
          className="z-[60] w-[240px] max-w-[calc(100vw-16px)] rounded-xl border-white/12 bg-[#101216] p-1.5 text-white shadow-[0_16px_40px_rgba(0,0,0,0.55)]"
        >
          {upcoming && (
            <DropdownMenuItem
              onSelect={() => downloadGameIcs(game)}
              aria-label={`Adicionar ${game.home_team} à agenda`}
              className={menuItemClass}
            >
              <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden />
              Adicionar à agenda
            </DropdownMenuItem>
          )}
          {(upcoming || live) && (
            <DropdownMenuItem
              onSelect={() => void handleShareImage()}
              disabled={shareBusy}
              aria-label="Compartilhar como imagem"
              className={menuItemClass}
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden />
              Compartilhar como imagem
            </DropdownMenuItem>
          )}
          {followTargets.map((target) => (
            <DropdownMenuCheckboxItem
              key={target.label}
              checked={target.followed}
              onCheckedChange={() => handleFollow(target)}
              aria-label={`${target.followed ? "Deixar de seguir" : "Seguir"} ${target.label}`}
              title={target.followed ? `Você segue ${target.label} neste dispositivo` : `Seguir ${target.label} neste dispositivo`}
              className={`${menuItemClass} [&>span:first-child]:hidden`}
            >
              {target.followed ? (
                <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              ) : (
                <Plus className="h-4 w-4 shrink-0" aria-hidden />
              )}
              <span className="min-w-0 truncate">
                {target.followed ? "Seguindo" : "Seguir"} {target.label}
              </span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <NotificationPermissionDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onConfirmPrePermission={async () => {
          setDialog(null);
          await attemptReminder();
        }}
        onRetryFromHelp={handleRetryFromHelp}
        helpFooter={
          <button
            type="button"
            onClick={() => {
              downloadGameIcs(game);
              setDialog(null);
            }}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/15 px-4 text-sm font-bold text-white/80 hover:bg-white/10 transition active:scale-95"
          >
            Adicionar à agenda (.ics)
          </button>
        }
      />
    </div>
  );
};
