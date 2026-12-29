import { useCallback, useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import {
  dispatchInstallPromptVisibility,
  INSTALL_ENGAGED_EVENT,
  isIosDevice,
  isStandaloneDisplay,
  loadInstallDismissedAt,
  loadInstallEngaged,
  recordInstallVisit,
  saveInstallDismissed,
  shouldShowInstallPrompt,
} from "@/lib/installPrompt";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Convite de instalação do app (PWA): aparece só depois de
 * engajamento (lembrete ativado) ou na segunda visita, é
 * dispensável (adia 14 dias) e nunca cobre a BottomNav.
 * Android/Chrome usa o beforeinstallprompt; iPhone mostra o
 * passo a passo do Safari (Compartilhar → Adicionar à Tela de Início).
 */
export const InstallPrompt = () => {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visits, setVisits] = useState(0);
  const [engaged, setEngaged] = useState(() => loadInstallEngaged());
  const [dismissedAt, setDismissedAt] = useState<number | null>(() =>
    loadInstallDismissedAt(),
  );
  const [ios] = useState(() => isIosDevice());
  const [standalone] = useState(() => isStandaloneDisplay());

  useEffect(() => {
    setVisits(recordInstallVisit());
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onEngaged = () => setEngaged(true);
    const onInstalled = () => setDeferred(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener(INSTALL_ENGAGED_EVENT, onEngaged);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener(INSTALL_ENGAGED_EVENT, onEngaged);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    const now = Date.now();
    saveInstallDismissed(now);
    setDismissedAt(now);
  }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    if (choice?.outcome !== "accepted") dismiss();
  }, [deferred, dismiss]);

  const visible = shouldShowInstallPrompt({
    canInstall: deferred !== null || ios,
    standalone,
    visits,
    engaged,
    dismissedAt,
    now: Date.now(),
  });
  // Quem flutua no mesmo canto (botão Agora) esconde-se enquanto o
  // convite está visível, para não empilhar dois elementos fixos.
  useEffect(() => {
    dispatchInstallPromptVisibility(visible);
    return () => dispatchInstallPromptVisibility(false);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="complementary"
      aria-label="Instalar o app Canal do Brito"
      className="fixed left-4 right-4 z-50 mx-auto max-w-[430px] rounded-2xl border border-white/12 bg-[#101216] p-4 shadow-[0_16px_40px_rgba(0,0,0,0.55)]"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 76px)" }}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-white">Instale o Canal do Brito</p>
          <p className="mt-1 text-[13px] leading-relaxed text-white/70">
            {ios && !deferred ? (
              <>
                Toque em <Share className="inline h-4 w-4 align-text-bottom" aria-hidden />{" "}
                Compartilhar e depois em “Adicionar à Tela de Início” para abrir a agenda
                como app e receber os avisos.
              </>
            ) : (
              "Abra a agenda direto da tela inicial, sem procurar o link no WhatsApp."
            )}
          </p>
          {deferred && (
            <button
              type="button"
              onClick={install}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#00ff87] px-4 text-sm font-bold text-[#07080a] transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <Download className="h-4 w-4" aria-hidden />
              Instalar app
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dispensar convite de instalação"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </div>
  );
};
