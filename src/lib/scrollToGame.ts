/**
 * Leva o cliente do destaque/hero até o card do jogo na lista
 * (Lote B: destaque clicável com CTA, sem beco sem ação). O card
 * tem id `game-{id}` (GamePremiumCard) e scroll-margin próprio.
 * Retorna false se o card não estiver montado (filtro ativo etc.).
 */
export function scrollToGame(gameId: string): boolean {
  if (typeof document === "undefined") return false;
  const el = document.getElementById(`game-${gameId}`);
  if (!el) return false;
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
  el.classList.add("ring-2", "ring-[#00ff87]/80");
  window.setTimeout(() => el.classList.remove("ring-2", "ring-[#00ff87]/80"), 2200);
  return true;
}
