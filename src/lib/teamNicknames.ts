/**
 * Apelidos de times brasileiros para a busca pública.
 *
 * O cliente procura como fala: "Mengão", "Verdão", "Timão". A busca
 * é substring sobre os nomes gravados, então sem este dicionário o
 * apelido não acha nada.
 *
 * Regra de ambiguidade: apelido que serve para vários clubes
 * ("Tricolor", "Leão", "Alvinegro", "Rubro-Negro") expande para
 * TODOS os clubes plausíveis — a busca mostra todos e o cliente
 * refina. Apelido inequívoco expande só para o clube dele.
 * Chaves e valores já normalizados (sem acento, minúsculas).
 */

const TEAM_NICKNAMES: Record<string, string[]> = {
  // Inequívocos
  mengao: ["flamengo"],
  mengo: ["flamengo"],
  verdao: ["palmeiras"],
  porco: ["palmeiras"],
  timao: ["corinthians"],
  coringao: ["corinthians"],
  galo: ["atletico-mg", "atletico mineiro"],
  peixe: ["santos"],
  fogao: ["botafogo"],
  cruzmaltino: ["vasco"],
  "cruz-maltino": ["vasco"],
  gigante: ["vasco"],
  colorado: ["internacional"],
  imortal: ["gremio"],
  furacao: ["athletico"],
  coxa: ["coritiba"],
  raposa: ["cruzeiro"],
  cabuloso: ["cruzeiro"],
  tricolorpau: ["sao paulo"],
  soberano: ["sao paulo"],
  fluzao: ["fluminense"],
  esquadrao: ["bahia"],
  vozao: ["ceara"],
  laion: ["fortaleza"],
  papao: ["paysandu"],
  tubarao: ["londrina"],
  bugre: ["guarani"],
  macaca: ["ponte preta"],
  // Ambíguos: expandem para todos os plausíveis
  tricolor: ["sao paulo", "fluminense", "gremio", "bahia", "fortaleza", "santa cruz"],
  leao: ["fortaleza", "sport", "vitoria", "remo"],
  alvinegro: ["corinthians", "botafogo", "santos", "atletico-mg", "ceara"],
  "rubro-negro": ["flamengo", "athletico", "vitoria", "sport"],
  rubronegro: ["flamengo", "athletico", "vitoria", "sport"],
  azulino: ["remo", "csa", "avai"],
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Expande a consulta se ela for (ou começar com) um apelido conhecido.
 * Retorna fragmentos normalizados de nomes de clubes para casar por
 * substring contra os times do jogo. Consulta comum retorna [].
 */
export function expandTeamNickname(query: string): string[] {
  const q = norm(query);
  if (!q) return [];
  const direct = TEAM_NICKNAMES[q] ?? TEAM_NICKNAMES[q.replace(/\s+/g, "")];
  if (direct) return direct;
  // "mengão hoje", "verdao x" — apelido como primeira palavra.
  const first = q.split(" ")[0];
  return TEAM_NICKNAMES[first] ?? [];
}

/** Verdadeiro quando algum time do jogo casa com a expansão do apelido. */
export function matchesTeamNickname(
  query: string,
  homeTeam: string,
  awayTeam: string | null | undefined,
): boolean {
  const fragments = expandTeamNickname(query);
  if (fragments.length === 0) return false;
  const teams = norm(`${homeTeam} ${awayTeam ?? ""}`);
  return fragments.some((f) => teams.includes(f));
}
