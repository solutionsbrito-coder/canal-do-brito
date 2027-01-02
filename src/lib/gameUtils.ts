export type SportType = 'football' | 'futsal' | 'basketball' | 'tennis' | 'f1' | 'mma' | 'volleyball' | 'handball' | 'hockey' | 'baseball' | 'rugby' | 'surf' | 'cycling' | 'boxing' | 'judo' | 'swimming' | 'golf' | 'athletics' | 'gymnastics' | 'esports'
  // Lote 1 (28/12/2026): esportes que já apareciam na programação mas
  // caíam no fallback 'football' ou colapsavam em outro esporte.
  | 'american_football' | 'table_tennis' | 'beach_volleyball' | 'motorcycle'
  // Lote 2 (28/12/2026): olímpicos e ocasionais.
  | 'skate' | 'triathlon' | 'climbing' | 'badminton' | 'taekwondo' | 'karate'
  | 'wrestling' | 'equestrian' | 'rowing' | 'canoeing' | 'sailing' | 'fencing'
  | 'archery' | 'weightlifting'
  // Lote 3 (01/01/2027): esqui alpino apareceu na agenda de 02/01 e
  // caiu em futebol; fila conhecida do lote 1+2 entra junto.
  | 'alpine_skiing' | 'snowboard' | 'padel' | 'beach_tennis'
  | 'poker' | 'snooker' | 'darts' | 'chess';

/** Realistic duration in minutes per sport (includes halftime, timeouts, stoppages) */
export const SPORT_DURATION: Record<SportType, number> = {
  football: 105,
  futsal: 90,
  basketball: 150,
  tennis: 210,
  f1: 130,
  mma: 180,
  volleyball: 120,
  handball: 100,
  hockey: 150,
  baseball: 210,
  rugby: 100,
  surf: 240,
  cycling: 300,
  boxing: 90,
  judo: 180,
  swimming: 180,
  golf: 300,
  athletics: 180,
  gymnastics: 180,
  esports: 180,
  american_football: 210,
  table_tennis: 120,
  beach_volleyball: 90,
  motorcycle: 90,
  skate: 180,
  triathlon: 240,
  climbing: 180,
  badminton: 120,
  taekwondo: 120,
  karate: 120,
  wrestling: 120,
  equestrian: 180,
  rowing: 120,
  canoeing: 120,
  sailing: 180,
  fencing: 120,
  archery: 120,
  weightlifting: 120,
  alpine_skiing: 180,
  snowboard: 180,
  padel: 120,
  beach_tennis: 120,
  poker: 300,
  snooker: 240,
  darts: 180,
  chess: 240,
};

/** Extra buffer after duration ends to cover delays/overtime */
export const LIVE_BUFFER_MINUTES = 15;

/** Sport emoji map */
export const SPORT_EMOJI: Record<SportType, string> = {
  football: '⚽',
  futsal: '🥅',
  basketball: '🏀',
  tennis: '🎾',
  f1: '🏎️',
  mma: '🥊',
  volleyball: '🏐',
  handball: '🤾',
  hockey: '🏒',
  baseball: '⚾',
  rugby: '🏉',
  surf: '🏄',
  cycling: '🚴',
  boxing: '🥊',
  judo: '🥋',
  swimming: '🏊',
  golf: '⛳',
  athletics: '🏃',
  gymnastics: '🤸',
  esports: '🎮',
  american_football: '🏈',
  table_tennis: '🏓',
  beach_volleyball: '🏖️',
  motorcycle: '🏍️',
  skate: '🛹',
  triathlon: '🏅',
  climbing: '🧗',
  badminton: '🏸',
  taekwondo: '🥋',
  karate: '🥋',
  wrestling: '🤼',
  equestrian: '🐎',
  rowing: '🚣',
  canoeing: '🛶',
  sailing: '⛵',
  fencing: '🤺',
  archery: '🏹',
  weightlifting: '🏋️',
  alpine_skiing: '⛷️',
  snowboard: '🏂',
  // Padel e beach tennis não têm emoji próprio: reusam 🎾/🏖️ como
  // MMA/boxe reusam 🥊 — o rótulo ao lado desambigua, e o parser
  // confere o texto da competição antes de cair em tênis/vôlei.
  padel: '🎾',
  beach_tennis: '🏖️',
  poker: '♠️',
  snooker: '🎱',
  darts: '🎯',
  chess: '♟️',
};

/** Sport label map */
export const SPORT_LABEL: Record<SportType, string> = {
  football: 'Futebol',
  futsal: 'Futsal',
  basketball: 'Basquete',
  tennis: 'Tênis',
  f1: 'Automobilismo',
  mma: 'MMA',
  volleyball: 'Vôlei',
  handball: 'Handebol',
  hockey: 'Hóquei',
  baseball: 'Baseball',
  rugby: 'Rugby',
  surf: 'Surf',
  cycling: 'Ciclismo',
  boxing: 'Boxe',
  judo: 'Judô',
  swimming: 'Natação',
  golf: 'Golf',
  athletics: 'Atletismo',
  gymnastics: 'Ginástica',
  esports: 'eSports',
  american_football: 'Futebol Americano',
  table_tennis: 'Tênis de Mesa',
  beach_volleyball: 'Vôlei de Praia',
  motorcycle: 'Motociclismo',
  skate: 'Skate',
  triathlon: 'Triatlo',
  climbing: 'Escalada',
  badminton: 'Badminton',
  taekwondo: 'Taekwondo',
  karate: 'Karatê',
  wrestling: 'Wrestling',
  equestrian: 'Hipismo',
  rowing: 'Remo',
  canoeing: 'Canoagem',
  sailing: 'Vela',
  fencing: 'Esgrima',
  archery: 'Tiro com Arco',
  weightlifting: 'Levantamento de Peso',
  alpine_skiing: 'Esqui Alpino',
  snowboard: 'Snowboard',
  padel: 'Padel',
  beach_tennis: 'Beach Tennis',
  poker: 'Pôquer',
  snooker: 'Sinuca',
  darts: 'Dardos',
  chess: 'Xadrez',
};

/** Códigos de esporte do catálogo público (46). */
export const KNOWN_SPORT_TYPES: ReadonlySet<string> = new Set(Object.keys(SPORT_LABEL));

export function isKnownSportType(sport: string | null | undefined): sport is SportType {
  return !!sport && KNOWN_SPORT_TYPES.has(sport);
}

/**
 * Rótulo público de um esporte. Esporte fora do catálogo (ex.: um
 * sport_type novo gravado antes de entrar no catálogo) mostra o nome
 * cru formatado — nunca "Futebol" silencioso.
 */
export function sportLabelFor(sport: string | null | undefined): string {
  if (isKnownSportType(sport)) return SPORT_LABEL[sport];
  const raw = (sport ?? "").trim().replace(/[_-]+/g, " ");
  if (!raw) return "Esporte";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Emoji público: 🏆 genérico para esporte fora do catálogo. */
export function sportEmojiFor(sport: string | null | undefined): string {
  return isKnownSportType(sport) ? SPORT_EMOJI[sport] : "🏆";
}

/** Sports that don't have two adversarial teams (e.g. motorsport).
 * Tênis NÃO está aqui de propósito: tênis e tênis de mesa são
 * confrontos 1x1 — incluí-lo gerava o alerta falso "x indevido em
 * evento único" em todo jogo de tênis e sugeria juntar o confronto
 * num título único. */
const NON_ADVERSARIAL: SportType[] = ['f1', 'mma', 'surf', 'cycling', 'swimming', 'golf', 'athletics', 'gymnastics',
  // Eventos de etapa/prova (mesma convenção de atletismo/maratona).
  // Confrontos 1x1 ou por equipes ficam fora, como o tênis: futebol
  // americano, tênis de mesa, vôlei de praia, badminton, taekwondo,
  // karatê, wrestling, esgrima e tiro com arco.
  'motorcycle', 'skate', 'triathlon', 'climbing', 'equestrian', 'rowing',
  'canoeing', 'sailing', 'weightlifting',
  // Lote 3: provas de neve e mesa de pôquer são título único; padel,
  // beach tennis, sinuca, dardos e xadrez são confrontos (fora).
  'alpine_skiing', 'snowboard', 'poker'];
export const isNonAdversarial = (st: SportType): boolean => NON_ADVERSARIAL.includes(st);

/** Textual hints that an entry is a single event (no "x" between two sides). */
const SINGLE_EVENT_RE = /\b(etapa|todas as quadras|gp\b|grande pr[eê]mio|round\s*\d|rodada|corrida|treino|classifica[cç][aã]o|sprint|final(?:\s+\w+)?$|maratona|prova|sess[aã]o|card\b|ufc\s*\d|dia\s*\d|torneio|open\b)/i;

/**
 * Decide whether a game should be rendered as a single event (title only)
 * instead of a "home x away" confrontation.
 */
export function isSingleEvent(g: { home_team: string; away_team?: string | null; sport_type?: string | null }): boolean {
  if (!g.away_team || !g.away_team.trim()) return true;
  if (g.away_team.trim().toLowerCase() === g.home_team.trim().toLowerCase()) return true;
  if (isNonAdversarial((g.sport_type || 'football') as SportType)) return true;
  return SINGLE_EVENT_RE.test(g.home_team) && !/\bx\b|\bvs\b/i.test(g.home_team);
}

export type GameStatus = 'live' | 'soon' | 'upcoming' | 'ended';

export function getGameStatus(
  g: { game_time: string; date: string; sport_type?: string | null },
  soonMinutes = 60,
): GameStatus {
  const st = (g.sport_type || 'football') as SportType;
  if (isGameCurrentlyLive(g.game_time, g.date, st)) return 'live';
  const mins = getMinutesUntilStart(g.game_time, g.date);
  if (mins === null) return 'ended';
  return mins <= soonMinutes ? 'soon' : 'upcoming';
}

export function formatScore(g: { home_score?: number | null; away_score?: number | null }): string | null {
  if (typeof g.home_score !== 'number' || typeof g.away_score !== 'number') return null;
  return `${g.home_score} x ${g.away_score}`;
}


/** Detect sport type from competition name and optional team names */
export function detectSportType(competition: string, teamNames?: string): SportType {
  const c = `${competition} ${teamNames || ''}`.toLowerCase();
  if (/\b(nba|nbb|euroleague|wnba|basquete)\b/i.test(c)) return 'basketball';
  if (/\b(nhl|h[oó]quei|hockey)\b/i.test(c) || /\b(maple leafs|bruins|penguins|canadiens|blackhawks|red wings|flyers|capitals|lightning|avalanche|oilers|canucks|senators|islanders|hurricanes|predators|blue jackets|sharks|ducks|coyotes|kraken|devils|sabres)\b/i.test(c)) return 'hockey';
  if (/\b(mlb|baseball|beisebol)\b/i.test(c) || /\b(yankees|red sox|dodgers|cubs|mets|astros|braves|phillies|padres|brewers|guardians|orioles|twins|rays|mariners|diamondbacks|rockies|pirates|royals|tigers|white sox|marlins)\b/i.test(c)) return 'baseball';
  if (/\b(rugby|sevens|svns|world rugby|super rugby)\b/i.test(c)) return 'rugby';
  if (/\b(futsal|lnf|cbfs|liga nacional de futsal)\b/i.test(c)) return 'futsal';
  if (/\b(handebol|handball|ehf|balonmano)\b/i.test(c)) return 'handball';
  if (/\b(gin[aá]stica|gymnastics|art[ií]stica|r[ií]tmica|trampolim|fig)\b/i.test(c)) return 'gymnastics';
  if (/\b(atletismo|athletics|diamond league|world athletics|maratona|meia.maratona|marathon|revezamento|heptatlo|decatlo|arremesso de peso|salto (?:em )?(?:dist[aâ]ncia|triplo|com vara|em altura))\b/i.test(c) || /\b\d{2,4}\s?m\s?(?:rasos|com barreiras|livres)\b/i.test(c)) return 'athletics';
  if (/\b(e[- ]?sports|esports|cblol|lol|league of legends|cs2|cs:?go|counter[- ]strike|valorant|dota\s?2?|free fire|rainbow six|r6|rocket league|fifa\s?e?sports|overwatch)\b/i.test(c)) return 'esports';

  // Futebol americano: sem "NCAA" puro (também é basquete universitário).
  if (/\b(nfl|super ?bowl|futebol americano|college football|american football)\b/i.test(c)) return 'american_football';
  // Tênis de mesa ANTES do tênis: a regex /tênis/ pegaria os dois.
  if (/\b(wtt|t[eê]nis de mesa|table tennis)\b/i.test(c)) return 'table_tennis';
  // Lote 3: beach tennis e padel ANTES do tênis (e do vôlei de praia).
  if (/\bbeach tennis\b/i.test(c)) return 'beach_tennis';
  if (/\bp[aá]del\b/i.test(c)) return 'padel';
  if (/\b(atp|wta|roland garros|wimbledon|us open|australian open|six kings slam)\b/i.test(c) || /t[eê]nis/i.test(c)) return 'tennis';
  // Motociclismo ANTES do automobilismo (MotoGP etc. colapsavam em f1).
  if (/\b(motogp|moto2|moto3|motovelocidade|motociclismo|motocross|mxgp|superbike|worldsbk)\b/i.test(c)) return 'motorcycle';
  if (/\b(f[oó]rmula[ -]?[1e]|f1|grande pr[eê]mio|automobilismo|indycar|indy nxt|stock car|e-prix|porsche|carrera cup|nascar|copa truck|truck series)\b/i.test(c) || /\bgp\b/i.test(c)) return 'f1';
  if (/\b(ufc|bellator|pfl|mma)\b/i.test(c)) return 'mma';
  // Sem \b final: o "ô" de "judô" não é \w em JS, e o \b após ele
  // faria a regex nunca casar "judô".
  if (/\b(jud[oô]|ijf)/i.test(c)) return 'judo';
  if (/\b(box[e]?|wbc|wba|wbo|ibf)\b/i.test(c)) return 'boxing';
  // Vôlei de praia ANTES do vôlei de quadra.
  if (/\b(beach pro tour|elite16|v[oô]lei de praia|beach volleyball)\b/i.test(c)) return 'beach_volleyball';
  if (/\b(superliga)\b/i.test(c) || /v[oô]lei/i.test(c) || /liga das na[çc][oõ]es.*v[oô]lei/i.test(c)) return 'volleyball';
  if (/\b(wsl|surf|pipeline|tahiti pro)\b/i.test(c)) return 'surf';
  if (/\b(tour de france|giro|vuelta|ciclismo|cycling|paris.roubaix|uci)\b/i.test(c)) return 'cycling';
  if (/\b(nata[çc][aã]o|swimming|fina|world aquatics)\b/i.test(c)) return 'swimming';
  if (/\b(golf|golfe|pga|masters|augusta|ryder cup|the open|lpga)\b/i.test(c)) return 'golf';
  // Lote 2 — olímpicos e ocasionais.
  if (/\b(sls|street league|skate)\b/i.test(c)) return 'skate';
  if (/\b(wtcs|ironman|triatlo|triathlon)\b/i.test(c)) return 'triathlon';
  if (/\b(ifsc|escalada|climbing)\b/i.test(c)) return 'climbing';
  if (/\b(bwf|badminton)\b/i.test(c)) return 'badminton';
  if (/\btaekwondo\b/i.test(c)) return 'taekwondo';
  // Sem \b final, mesmo motivo do judô ("ê" não é \w).
  if (/\bkarat[eê]/i.test(c)) return 'karate';
  if (/\b(wrestling|luta ol[ií]mpica)\b/i.test(c)) return 'wrestling';
  if (/\b(hipismo|equestre|equestrian)\b/i.test(c)) return 'equestrian';
  // "Remo" também é clube de futebol (Clube do Remo): só conta como
  // esporte quando abre o texto (competição) ou vem qualificado.
  if (/^\s*remo\b/i.test(c) || /\b(world rowing|remo ol[ií]mpico|regata de remo)\b/i.test(c)) return 'rowing';
  if (/\b(canoagem|canoa|icf)\b/i.test(c)) return 'canoeing';
  if (/\b(vela|regata|sailing|world sailing)\b/i.test(c)) return 'sailing';
  if (/\b(esgrima|fencing)\b/i.test(c)) return 'fencing';
  if (/\b(tiro com arco|archery|world archery)\b/i.test(c)) return 'archery';
  if (/\b(levantamento de peso|halterofilismo|lpo|iwf|weightlifting)\b/i.test(c)) return 'weightlifting';
  // Lote 3 (01/01/2027). Hashtag é a via principal; texto é conservador.
  // "Esqui aquático" NÃO é esqui alpino; "slalom" sozinho também é
  // canoagem — só conta qualificado.
  if (/\b(esqui alpino|alpine skiing|fis alpine|copa do mundo de esqui|slalom gigante|super-g)\b/i.test(c)) return 'alpine_skiing';
  if (/\bsnowboard\b/i.test(c)) return 'snowboard';
  // Pôquer: "poker" em nome de time/marca não classifica — exige
  // contexto de torneio ou sigla conhecida.
  if (/\b(wsop|bsop|pokerstars|poker ?stars)\b/i.test(c)
    || /\b(p[oô]quer|poker)\b[^.]*\b(torneio|campeonato|mesa final|main event)\b/i.test(c)
    || /\b(torneio|campeonato|mesa final|main event)\b[^.]*\b(p[oô]quer|poker)\b/i.test(c)) return 'poker';
  if (/\b(sinuca|snooker|bilhar)\b/i.test(c)) return 'snooker';
  if (/\b(dardos|darts|pdc)\b/i.test(c)) return 'darts';
  // Sem "xeque": metáfora comum em manchete de futebol.
  if (/\b(xadrez|chess|fide)\b/i.test(c)) return 'chess';
  return 'football';
}

/**
 * Returns today's date as YYYY-MM-DD in America/Sao_Paulo timezone.
 * Falls back to browser local timezone if Intl is unavailable.
 */
export function getLocalDateString(date?: Date): string {
  const d = date ?? new Date();
  try {
    // Format in São Paulo timezone
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d); // returns YYYY-MM-DD in en-CA locale
    return parts;
  } catch {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}

/**
 * Returns tomorrow's date as YYYY-MM-DD in America/Sao_Paulo timezone.
 */
export function getTomorrowDateString(): string {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return getLocalDateString(tomorrow);
}

/**
 * Sports-day rule (dia esportivo), corrected 08/11/2026: ONLY the game at
 * exactly 00:00 moves to the next day — it happens at the END of its
 * programming day (D+1 00:00, Brasília), not at the start of the calendar
 * day it is listed under. Games at 00:10, 01:00, 03:00, 04:00 etc. stay
 * on their stored date D. (The previous cutoff, < 05:00, was too wide.)
 */
export const MIDNIGHT_GAME_TIME = "00:00";

/** Returns true only for the game at exactly 00:00 — the only one the sports-day rule moves to D+1. */
export function isDawnGame(gameTime: string): boolean {
  return (gameTime || "00:00").slice(0, 5) === MIDNIGHT_GAME_TIME;
}

/** Shift a YYYY-MM-DD date by N calendar days (pure UTC arithmetic,
 * independent of the browser timezone). */
export function offsetDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/**
 * Day-view membership (dia esportivo): a game belongs to the view of day
 * D when its stored date is D, or when it is the 00:00 game stored under
 * D−1 — it happens at 00:00 of D, so the "today" live strip must include
 * it even though it is filed under yesterday. A 00:10 game on D−1 does
 * NOT carry over, and neither does a late-night game (e.g. 23:00 on D−1).
 */
export function belongsToDayView(
  game: { date: string; game_time: string },
  viewDate: string,
): boolean {
  if (game.date === viewDate) return true;
  return game.date === offsetDateString(viewDate, -1) && isDawnGame(game.game_time);
}

/**
 * Returns an absolute Date for a game given its date (YYYY-MM-DD) and time (HH:MM)
 * in the America/Sao_Paulo timezone (UTC-3).
 *
 * Sports-day rule: `gameDate` is the programming day. ONLY the game at
 * exactly 00:00 listed under day D happens at the END of day D, i.e. D+1
 * at that clock time (e.g. 00:00 on 07/11 is 08/11 00:00, Brasília).
 * Games at 00:10 and later stay on D. The stored `date` never changes —
 * only the effective instant moves, so the 00:00 game keeps showing on
 * day D's list, last, in sequence.
 */
export function getGameTimestamp(gameDate: string, gameTime: string): Date {
  const [h, m] = (gameTime || "00:00").split(":").map(Number);
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  // Noon anchored in São Paulo (-03:00) so the +1 day shift is independent
  // of the machine's local timezone.
  const d = new Date(`${gameDate}T12:00:00-03:00`);
  if (isDawnGame(gameTime)) d.setUTCDate(d.getUTCDate() + 1);
  const effectiveDate = d.toISOString().slice(0, 10);
  return new Date(`${effectiveDate}T${hh}:${mm}:00-03:00`);
}

/**
 * Effective (sports-day) date of a game as YYYY-MM-DD in America/Sao_Paulo:
 * D+1 only for the 00:00 game, D otherwise.
 */
export function getEffectiveGameDate(gameDate: string, gameTime: string): string {
  return getLocalDateString(getGameTimestamp(gameDate, gameTime));
}

/**
 * Short "DD/MM HH:mm" label for a Date, in America/Sao_Paulo.
 * Used for the effective game instant in the admin (activation list,
 * paste-flow preview), where the stored date and the effective instant
 * can differ (dawn games). Date and time are formatted separately:
 * a single pt-BR toLocaleString inserts a comma ("08/11, 00:00").
 */
export function formatShortDateTime(d: Date): string {
  const datePart = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${datePart} ${timePart}`;
}

/** "DD/MM HH:mm" of a game's effective (sports-day) start instant. */
export function formatEffectiveGameDateTime(gameDate: string, gameTime: string): string {
  return formatShortDateTime(getGameTimestamp(gameDate, gameTime));
}

/** Sort games by their effective (sports-day) start instant — the 00:00 game
 * (effective D+1) comes last in the programming day's sequence. */
export function sortByEffectiveStart<T extends { date: string; game_time: string }>(games: T[]): T[] {
  return [...games].sort(
    (a, b) => getGameTimestamp(a.date, a.game_time).getTime() - getGameTimestamp(b.date, b.game_time).getTime(),
  );
}

/**
 * Checks if a game is currently live based on its scheduled time and sport duration.
 */
export function isGameCurrentlyLive(gameTime: string, gameDate: string, sportType: SportType = 'football'): boolean {
  const now = new Date();
  const start = getGameTimestamp(gameDate, gameTime);
  const duration = (SPORT_DURATION[sportType] || 115) + LIVE_BUFFER_MINUTES;
  const end = new Date(start.getTime() + duration * 60_000);

  return now >= start && now < end;
}

/**
 * Returns elapsed minutes since game start, or null if game hasn't started
 * or duration has passed.
 */
export function getElapsedMinutes(gameTime: string, gameDate: string, sportType: SportType = 'football'): number | null {
  const now = new Date();
  const start = getGameTimestamp(gameDate, gameTime);
  const duration = (SPORT_DURATION[sportType] || 115) + LIVE_BUFFER_MINUTES;

  const elapsedMs = now.getTime() - start.getTime();
  if (elapsedMs < 0) return null;
  const elapsed = Math.floor(elapsedMs / 60_000);
  if (elapsed >= duration) return null;
  return elapsed;
}

/**
 * Returns minutes until a game starts, or null if game already started or passed.
 */
export function getMinutesUntilStart(gameTime: string, gameDate: string): number | null {
  const now = new Date();
  const start = getGameTimestamp(gameDate, gameTime);

  const diffMs = start.getTime() - now.getTime();
  if (diffMs <= 0) return null;
  return Math.ceil(diffMs / 60_000);
}

/**
 * Formats minutes into a human-readable countdown string (pt-BR).
 */
/**
 * Returns a Date object representing midnight of the given date in São Paulo (UTC-3).
 */
export function midnightInSaoPaulo(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00-03:00`);
}

export function formatCountdown(minutes: number): string {
  if (minutes < 1) return "Agora!";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}
