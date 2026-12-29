/**
 * Opções da fileira pública de filtro por canal.
 *
 * Ordenação: mais jogos hoje primeiro; empate desfeito pela ordem manual
 * do admin (`sort_order` do cadastro — menor primeiro; sem cadastro vai
 * para o fim) e depois pelo nome. Assim a ordem arrastada na aba Canais
 * tem efeito público sem esconder quem tem mais jogos no dia.
 */

export type ChannelFilterOption = {
  key: string;
  name: string;
  count: number;
  /** Abreviação cadastrada (chip compacto); null/ausente = nome completo. */
  short?: string | null;
  /** Ordem manual do admin; ausente = sem cadastro. */
  sortOrder?: number | null;
};

export function sortChannelFilterOptions(
  options: ChannelFilterOption[],
  limit = 14,
): ChannelFilterOption[] {
  return [...options]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const ao = a.sortOrder ?? Number.POSITIVE_INFINITY;
      const bo = b.sortOrder ?? Number.POSITIVE_INFINITY;
      if (ao !== bo) return ao - bo;
      return a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}
