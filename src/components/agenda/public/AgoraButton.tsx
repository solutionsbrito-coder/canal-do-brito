import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import {
  INSTALL_PROMPT_VISIBILITY_EVENT,
  isInstallPromptVisible,
} from "@/lib/installPrompt";

export type AgoraDirection = "up" | "down" | null;

/** Acima da BottomNav fixa (~60px) + respiro, respeitando safe-area. */
export const AGORA_BUTTON_BOTTOM = "calc(env(safe-area-inset-bottom) + 76px)";

/**
 * Decide se o botão "Agora" aparece e para onde aponta, a partir da
 * posição da seção alvo (ao vivo/próximos) na viewport:
 * - seção já passou (abaixo da barra fixa) → "up" (voltar);
 * - seção ainda está abaixo da dobra → "down" (descer até ela);
 * - seção visível → null (já está lá, botão some).
 */
export function agoraButtonDirection(
  rect: { top: number; bottom: number },
  viewportHeight: number,
  topOffset: number,
): AgoraDirection {
  if (rect.bottom <= topOffset) return "up";
  if (rect.top >= viewportHeight) return "down";
  return null;
}

interface Props {
  /** Só faz sentido hoje: amanhã não há "agora". */
  enabled: boolean;
}

/**
 * Botão flutuante "Agora": aparece quando o usuário rolou para longe da
 * seção ao vivo/próximos (marcada com data-agora-target) e, ao tocar,
 * rola de volta até ela. Sem seção alvo (tudo encerrado, amanhã, filtro
 * sem jogo ao vivo/próximo), não renderiza.
 */
export const AgoraButton = ({ enabled }: Props) => {
  const [direction, setDirection] = useState<AgoraDirection>(null);
  // Convite de instalação ocupa o mesmo canto inferior: enquanto ele
  // está visível, o Agora some (não empilhar dois elementos fixos).
  const [installPromptVisible, setInstallPromptVisible] = useState(() =>
    isInstallPromptVisible(),
  );

  useEffect(() => {
    const onVisibility = (e: Event) => {
      setInstallPromptVisible(
        Boolean((e as CustomEvent<{ visible?: boolean }>).detail?.visible),
      );
    };
    window.addEventListener(INSTALL_PROMPT_VISIBILITY_EVENT, onVisibility);
    return () =>
      window.removeEventListener(INSTALL_PROMPT_VISIBILITY_EVENT, onVisibility);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setDirection(null);
      return;
    }
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const target = document.querySelector<HTMLElement>("[data-agora-target]");
        if (!target) {
          setDirection(null);
          return;
        }
        const offsetVar = getComputedStyle(target)
          .getPropertyValue("--agenda-sticky-offset")
          .trim();
        const topOffset = parseFloat(offsetVar) || 54;
        setDirection(
          agoraButtonDirection(target.getBoundingClientRect(), window.innerHeight, topOffset),
        );
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [enabled]);

  if (!enabled || !direction || installPromptVisible) return null;

  const go = () => {
    const target = document.querySelector<HTMLElement>("[data-agora-target]");
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <button
      type="button"
      onClick={go}
      aria-label={
        direction === "up"
          ? "Voltar para os jogos ao vivo"
          : "Ir para os jogos ao vivo"
      }
      // bottom acima da BottomNav fixa (~60px + safe-area): com 16px
      // o botão cobria a navegação inferior no celular.
      className="fixed right-4 z-50 flex min-h-11 items-center gap-1.5 rounded-full bg-[#ff3b3b] px-4 text-sm font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      style={{ bottom: AGORA_BUTTON_BOTTOM }}
    >
      <span aria-hidden>🔴</span>
      Agora
      {direction === "up" ? (
        <ArrowUp className="h-4 w-4" aria-hidden />
      ) : (
        <ArrowDown className="h-4 w-4" aria-hidden />
      )}
    </button>
  );
};
