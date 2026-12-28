import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Fileira horizontal de chips de filtro (status, canais, esportes).
 *
 * - Fade nas bordas (mask) só no lado em que ainda há conteúdo para
 *   rolar — mesmo padrão visual do admin (AdminProgramacao), mas
 *   dinâmico: sem rolagem possível, sem fade; rolou para a direita,
 *   o fade aparece à esquerda também.
 * - Ao selecionar um chip, rola a fileira até ele ficar visível
 *   (centralizado), sem rolar a página.
 */
export function useFilterRow(activeKey: string | null, layoutKey?: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const firstRun = useRef(true);

  const updateFade = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setFade({
      left: el.scrollLeft > 4,
      right: maxScroll > 4 && el.scrollLeft < maxScroll - 4,
    });
  }, []);

  // Recalcula o fade ao montar, ao trocar o filtro ativo (chips podem
  // entrar/sair), quando a fileira sai de um estado colapsado
  // (layoutKey) e ao redimensionar a janela.
  useEffect(() => {
    updateFade();
    window.addEventListener("resize", updateFade);
    return () => window.removeEventListener("resize", updateFade);
  }, [activeKey, layoutKey, updateFade]);

  // Chip ativo sempre visível dentro da fileira.
  useEffect(() => {
    const el = ref.current;
    if (!el || activeKey === null) {
      firstRun.current = false;
      return;
    }
    const chip = el.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (chip) {
      // offsetLeft é relativo ao offsetParent (nem sempre a fileira);
      // rects dão a posição real dentro do contêiner rolável.
      const chipRect = chip.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const target =
        el.scrollLeft +
        (chipRect.left - elRect.left) -
        el.clientWidth / 2 +
        chipRect.width / 2;
      const maxScroll = el.scrollWidth - el.clientWidth;
      const left = Math.max(0, Math.min(target, maxScroll));
      if (Math.abs(left - el.scrollLeft) > 4) {
        const reduced = window.matchMedia?.(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        try {
          el.scrollTo({
            left,
            behavior: firstRun.current || reduced ? "auto" : "smooth",
          });
        } catch {
          el.scrollLeft = left;
        }
      }
    }
    firstRun.current = false;
    // O fade muda junto com a rolagem programática.
    const id = window.setTimeout(updateFade, 350);
    return () => window.clearTimeout(id);
  }, [activeKey, updateFade]);

  const mask = fade.left && fade.right
    ? "linear-gradient(to right, transparent, black 24px, black calc(100% - 24px), transparent)"
    : fade.right
      ? "linear-gradient(to right, black calc(100% - 24px), transparent)"
      : fade.left
        ? "linear-gradient(to right, transparent, black 24px)"
        : undefined;

  const style: CSSProperties = {
    scrollbarWidth: "none",
    ...(mask ? { maskImage: mask, WebkitMaskImage: mask } : {}),
  };

  return { ref, style, onScroll: updateFade };
}
