import { offsetDateString } from "@/lib/gameUtils";

/**
 * Navegação de dias da Programação pública: ontem (placares, só
 * leitura) até +7 dias. Amanhã é sempre alcançável — mesmo vazio,
 * mostra o estado "agenda ainda não publicada" em vez de sumir.
 * Dias futuros além de amanhã só aparecem quando já têm programação
 * publicada, para não oferecer uma semana de dias vazios.
 */

export const DAY_NAV_PAST = 1;
export const DAY_NAV_FUTURE = 7;

export function allowedScheduleDates(today: string): string[] {
  const dates: string[] = [];
  for (let offset = -DAY_NAV_PAST; offset <= DAY_NAV_FUTURE; offset++) {
    dates.push(offsetDateString(today, offset));
  }
  return dates;
}

export function isAllowedScheduleDate(date: string, today: string): boolean {
  return allowedScheduleDates(today).includes(date);
}

export interface DayNavItem {
  date: string;
  /** Deslocamento em dias a partir de hoje (-1 ontem, 0 hoje, 1 amanhã). */
  offset: number;
  count: number;
}

/**
 * Dias exibidos na fileira de navegação: ontem, hoje e amanhã sempre;
 * +2..+7 só com programação publicada (count > 0).
 */
export function visibleDayNavItems(
  today: string,
  countsByDate: Record<string, number>,
): DayNavItem[] {
  const items: DayNavItem[] = [];
  for (let offset = -DAY_NAV_PAST; offset <= DAY_NAV_FUTURE; offset++) {
    const date = offsetDateString(today, offset);
    const count = countsByDate[date] ?? 0;
    if (offset > 1 && count === 0) continue;
    items.push({ date, offset, count });
  }
  return items;
}

/** Título da agenda para o dia selecionado. */
export function agendaTitleFor(offset: number, weekdayLabel: string): string {
  if (offset === 0) return "AGENDA DE HOJE";
  if (offset === 1) return "AGENDA DE AMANHÃ";
  if (offset === -1) return "AGENDA DE ONTEM";
  return `AGENDA DE ${weekdayLabel.toUpperCase()}`;
}
