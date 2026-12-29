import type { ReactNode } from "react";

interface Props {
  emoji: string;
  label: string;
  count: number;
  hint?: string;
  labelClassName?: string;
  countClassName?: string;
  /** Ação opcional à direita (ex.: seguir o esporte da seção). */
  action?: ReactNode;
}

/**
 * Cabeçalho de seção fixo (sticky): gruda abaixo da navbar + barra de
 * filtros enquanto a seção rola, para o usuário não perder o contexto
 * numa lista longa. O deslocamento vem de --agenda-sticky-offset, medido
 * na ProgramacaoTab a partir da altura real da barra de filtros (que varia
 * com "Filtros" aberto/fechado e mobile/desktop). Fundo sólido para os
 * cards não vazarem por trás; z abaixo da navbar/barra (z-40).
 */
export const SectionHeader = ({
  emoji,
  label,
  count,
  hint,
  labelClassName = "text-white",
  countClassName = "text-white/65",
  action,
}: Props) => (
  <h2
    data-section-header
    className="sticky top-[var(--agenda-sticky-offset,54px)] z-30 flex items-baseline gap-2 text-[20px] uppercase tracking-wide mb-2.5 py-1.5 bg-background"
    style={{ fontFamily: "Bebas Neue, sans-serif" }}
  >
    <span className="text-[22px] leading-none" aria-hidden>{emoji}</span>
    <span className={labelClassName}>{label}</span>
    <span className={`${countClassName} text-xs normal-case tracking-normal font-normal`}>
      · {count} {count === 1 ? "jogo" : "jogos"}
      {hint ? ` · ${hint}` : ""}
    </span>
    {action && <span className="ml-auto normal-case tracking-normal">{action}</span>}
  </h2>
);
