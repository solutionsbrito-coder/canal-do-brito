import { useState, useRef, useEffect, useMemo } from "react";
import { detectSportType, isNonAdversarial, SPORT_EMOJI, SPORT_LABEL, type SportType } from "@/lib/gameUtils";
import { isKnownChannel, channelHasLogo } from "@/components/public/ChannelBadge";
import { resolveChannel, normalizeChannelList } from "@/lib/channelResolver";
import { UnknownChannelActions } from "./UnknownChannelActions";
import { useChannelMappings } from "@/hooks/useChannelMappings";
import { Checkbox } from "@/components/ui/checkbox";
import { gameKey } from "@/lib/dedup";
import { isChannelFragment } from "@/components/public/channelLogos";
import { getLocalDateString, midnightInSaoPaulo, isDawnGame, getEffectiveGameDate, getGameTimestamp, sortByEffectiveStart, formatEffectiveGameDateTime } from "@/lib/gameUtils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogTrigger, AlertDialogContent, AlertDialogHeader,
  AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { useInsertDailyGames, fetchExistingGameKeys, type DailyGame } from "@/hooks/useDailyGames";
import { GamePremiumCard } from "@/components/agenda/public/GamePremiumCard";
import { Loader2, FileText, Trash2, Check, Pencil, X, Clipboard, Clock, CheckSquare, Square, AlertTriangle, Camera, Copy, Wand2, Eye, ListChecks, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useCreateScheduleVersion, useRepublishScheduleDay, RepublishError } from "@/hooks/useScheduleVersions";

export interface ParsedGame {
  home_team: string;
  away_team: string;
  competition: string;
  competition_detail: string;
  game_time: string;
  channels: string[];
  is_womens: boolean;
  date: string;
  selected: boolean;
  sport_type?: SportType;
  /** Como o esporte foi classificado: tag explícita, emoji, cabeçalho de seção, texto ou padrão */
  sportSource?: "tag" | "emoji" | "seção" | "texto" | "padrão";
  /** Erros BLOQUEANTES de importação (horário inválido, data inválida…).
   *  Jogo selecionado com erro não publica — nem com o checkbox de revisão. */
  parseErrors?: string[];
  /** Tags `#esporte` não reconhecidas no texto (ex.: "#curling"). O esporte
   *  cai na detecção comum, mas o aviso é visível e contado no checklist. */
  unknownSportTags?: string[];
}

/** Linha do texto colado que não virou jogo (ou que trouxe um problema),
 *  com o motivo — nada some em silêncio na importação. */
export interface IgnoredImportLine {
  line: string;
  reason: string;
}

export interface ParseScheduleResult {
  games: ParsedGame[];
  ignoredLines: IgnoredImportLine[];
}

const PLACEHOLDER = `Cole aqui a programação do dia...

Exemplo:
📅**Dia 20/03**

Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv, Premiere`;

const COMP_LINE_RE = /(?:🏆|🎾|🏎️|🏎|🥊|🏀|🏐|🏒|⚾|🏉|🏄|🚴|⛳|🏊|🏃|🤸|🤾|🎮|🥅|🏈|🏓|🏖️|🏖|🏍️|🏍|🥋|🛹|🏅|🧗|🏸|🤼|🐎|🚣|🛶|⛵|🤺|🏹|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟|[⏰🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛]|\/)/;

/** Map emoji at start of competition line to sport_type */
function detectSportFromEmoji(compLine: string): SportType | null {
  // Lote 3: 🎾/🏖️ são compartilhados — o texto desambigua antes.
  if (/^🎾/.test(compLine) && /\bbeach tennis\b/i.test(compLine)) return 'beach_tennis';
  if (/^🎾/.test(compLine) && /\bp[aá]del\b/i.test(compLine)) return 'padel';
  if (/^🎾/.test(compLine)) return 'tennis';
  if (/^(?:🏎️|🏎)/.test(compLine)) return 'f1';
  if (/^🏀/.test(compLine)) return 'basketball';
  if (/^🏐/.test(compLine)) return 'volleyball';
  if (/^🏒/.test(compLine)) return 'hockey';
  if (/^⚾/.test(compLine)) return 'baseball';
  if (/^🏉/.test(compLine)) return 'rugby';
  if (/^🏄/.test(compLine)) return 'surf';
  if (/^🚴/.test(compLine)) return 'cycling';
  if (/^⛳/.test(compLine)) return 'golf';
  if (/^🏊/.test(compLine)) return 'swimming';
  if (/^🏃/.test(compLine)) return 'athletics';
  if (/^🤸/.test(compLine)) return 'gymnastics';
  if (/^🤾/.test(compLine)) return 'handball';
  if (/^🎮/.test(compLine)) return 'esports';
  if (/^🥅/.test(compLine)) return 'futsal';
  if (/^🏈/.test(compLine)) return 'american_football';
  if (/^🏓/.test(compLine)) return 'table_tennis';
  if (/^(?:🏖️|🏖)/.test(compLine) && /\bbeach tennis\b/i.test(compLine)) return 'beach_tennis';
  if (/^(?:🏖️|🏖)/.test(compLine)) return 'beach_volleyball';
  if (/^(?:🏍️|🏍)/.test(compLine)) return 'motorcycle';
  if (/^🥋/.test(compLine)) return 'judo'; // taekwondo/karatê entram por tag/texto
  if (/^🛹/.test(compLine)) return 'skate';
  if (/^🏅/.test(compLine)) return 'triathlon';
  if (/^🧗/.test(compLine)) return 'climbing';
  if (/^🏸/.test(compLine)) return 'badminton';
  if (/^🤼/.test(compLine)) return 'wrestling';
  if (/^🐎/.test(compLine)) return 'equestrian';
  if (/^🚣/.test(compLine)) return 'rowing';
  if (/^🛶/.test(compLine)) return 'canoeing';
  if (/^⛵/.test(compLine)) return 'sailing';
  if (/^🤺/.test(compLine)) return 'fencing';
  if (/^🏹/.test(compLine)) return 'archery';
  if (/^(?:🏋️|🏋)/.test(compLine)) return 'weightlifting';
  if (/^(?:⛷️|⛷)/.test(compLine)) return 'alpine_skiing';
  if (/^🏂/.test(compLine)) return 'snowboard';
  if (/^(?:♠️|♠)/.test(compLine)) return 'poker';
  if (/^🎱/.test(compLine)) return 'snooker';
  if (/^🎯/.test(compLine)) return 'darts';
  if (/^(?:♟️|♟)/.test(compLine)) return 'chess';
  if (/^⚽/.test(compLine) && /futsal/i.test(compLine)) return 'futsal';
  if (/^🥊/.test(compLine)) return null; // boxing or mma — let detectSportType decide
  if (/^🏆/.test(compLine)) return null; // generic trophy — skip
  return null;
}

/** Canonical `#esporte` tags → SportType. Car categories collapse into `f1`
 *  and motorcycle categories into `motorcycle` (the category name stays
 *  in the competition text). */
const SPORT_TAG_MAP: Record<string, SportType> = {
  futebol: 'football', football: 'football', futebolfeminino: 'football',
  futsal: 'futsal',
  basquete: 'basketball', basketball: 'basketball', nba: 'basketball', wnba: 'basketball', nbb: 'basketball',
  volei: 'volleyball', volleyball: 'volleyball',
  voleidepraia: 'beach_volleyball', beachvolleyball: 'beach_volleyball',
  handebol: 'handball', handball: 'handball',
  tenis: 'tennis', tennis: 'tennis',
  f1: 'f1', formula1: 'f1',
  stockcar: 'f1', formulae: 'f1', indycar: 'f1', nascar: 'f1',
  automobilismo: 'f1', turismo: 'f1', rally: 'f1',
  motogp: 'motorcycle', moto2: 'motorcycle', moto3: 'motorcycle',
  motovelocidade: 'motorcycle', motocross: 'motorcycle', motociclismo: 'motorcycle',
  mma: 'mma', ufc: 'mma', bellator: 'mma', pfl: 'mma',
  boxe: 'boxing', boxing: 'boxing',
  judo: 'judo',
  baseball: 'baseball', beisebol: 'baseball', mlb: 'baseball',
  rugby: 'rugby', rugbi: 'rugby',
  hoquei: 'hockey', hockey: 'hockey', nhl: 'hockey',
  surfe: 'surf', surf: 'surf',
  ciclismo: 'cycling', cycling: 'cycling',
  golfe: 'golf', golf: 'golf',
  natacao: 'swimming', swimming: 'swimming',
  atletismo: 'athletics', athletics: 'athletics',
  ginastica: 'gymnastics', gymnastics: 'gymnastics',
  esports: 'esports', esport: 'esports', egames: 'esports',
  // Lote 1+2 (28/12/2026). #football continua sendo futebol (soccer).
  futebolamericano: 'american_football', nfl: 'american_football',
  tenisdemesa: 'table_tennis', wtt: 'table_tennis',
  skate: 'skate',
  triatlo: 'triathlon', triathlon: 'triathlon', ironman: 'triathlon',
  escalada: 'climbing', climbing: 'climbing',
  badminton: 'badminton',
  taekwondo: 'taekwondo',
  karate: 'karate',
  wrestling: 'wrestling',
  hipismo: 'equestrian', equestrian: 'equestrian',
  remo: 'rowing', rowing: 'rowing',
  canoagem: 'canoeing', canoeing: 'canoeing',
  vela: 'sailing', sailing: 'sailing',
  esgrima: 'fencing', fencing: 'fencing',
  tirocomarco: 'archery', archery: 'archery',
  levantamentodepeso: 'weightlifting', lpo: 'weightlifting',
  halterofilismo: 'weightlifting', weightlifting: 'weightlifting',
  // Lote 3 (01/01/2027). #esqui é aceito como esqui alpino (manual);
  // #esquiaquatico continua desconhecida e avisa. O prompt só emite
  // #esquialpino.
  esquialpino: 'alpine_skiing', esqui: 'alpine_skiing',
  snowboard: 'snowboard',
  padel: 'padel',
  beachtennis: 'beach_tennis',
  poquer: 'poker', poker: 'poker',
  sinuca: 'snooker', bilhar: 'snooker', snooker: 'snooker',
  dardos: 'darts', darts: 'darts',
  xadrez: 'chess', chess: 'chess',
};

const SPORT_TAG_RE = /(?:^|[\s\/|,;·—–-])#([\p{L}0-9]+)/gu;

/** Normalize a tag slug: lowercase, strip accents/spaces. */
function normalizeTagSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Extract the first recognized `#esporte` tag from a line. */
export function parseSportTag(line: string): SportType | null {
  SPORT_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SPORT_TAG_RE.exec(line))) {
    const mapped = SPORT_TAG_MAP[normalizeTagSlug(m[1])];
    if (mapped) return mapped;
  }
  return null;
}

/** Tags `#algo` da linha que NÃO são um esporte conhecido (com o `#`). */
export function extractUnknownSportTags(line: string): string[] {
  SPORT_TAG_RE.lastIndex = 0;
  const unknown: string[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = SPORT_TAG_RE.exec(line))) {
    const slug = normalizeTagSlug(m[1]);
    if (!SPORT_TAG_MAP[slug] && !seen.has(slug)) {
      seen.add(slug);
      unknown.push(`#${m[1]}`);
    }
  }
  return unknown;
}

/** Remove every `#tag` (and the separator that precedes it) from a line. */
export function stripSportTags(line: string): string {
  return line
    .replace(/\s*[\/|]\s*#[\p{L}0-9]+/gu, "")
    .replace(/\s*#[\p{L}0-9]+/gu, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\/|,;]+$/, "")
    .trim();
}



/** Recognize a section header line like "🏀 BASQUETE", "🎾 TÊNIS", "🏐 VÔLEI DE PRAIA",
 *  "🏎️ AUTOMOBILISMO", "⚾ BASEBALL", "⚽ FUTEBOL". Returns the SportType implied by the
 *  emoji, or null if the line doesn't match the pattern. */
const SECTION_HEADER_SPORT_RE =
  /^(⚽|🏀|🎾|🏎️|🏎|🥊|🏐|🏒|⚾|🏉|🏄|🚴|⛳|🏊|🏃|🤸|🤾|🎮|🥅|🏈|🏓|🏖️|🏖|🏍️|🏍|🥋|🛹|🏅|🧗|🏸|🤼|🐎|🚣|🛶|⛵|🤺|🏹|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟)\s+([A-ZÀ-ÝÇÃÕÉÊÁÍÚÓÔÂ ]{3,30})$/;

function detectSectionHeaderSport(line: string): SportType | null {
  const m = line.match(SECTION_HEADER_SPORT_RE);
  if (!m) return null;
  const emoji = m[1];
  const title = m[2];
  switch (emoji) {
    case '⚽': return /futsal/i.test(title) ? 'futsal' : 'football';
    case '🥅': return 'futsal';
    case '🏀': return 'basketball';
    case '🎾':
      if (/BEACH TENNIS/i.test(title)) return 'beach_tennis';
      if (/PADEL/i.test(title)) return 'padel';
      return 'tennis';
    case '🏎️':
    case '🏎': return 'f1';
    case '🥊': return 'mma';
    case '🏐': return 'volleyball';
    case '🤾': return 'handball';
    case '🏒': return 'hockey';
    case '⚾': return 'baseball';
    case '🏉': return 'rugby';
    case '🏄': return 'surf';
    case '🚴': return 'cycling';
    case '⛳': return 'golf';
    case '🏊': return 'swimming';
    case '🏃': return 'athletics';
    case '🤸': return 'gymnastics';
    case '🎮': return 'esports';
    case '🏈': return 'american_football';
    case '🏓': return 'table_tennis';
    case '🏖️':
    case '🏖':
      if (/BEACH TENNIS/i.test(title)) return 'beach_tennis';
      return 'beach_volleyball';
    case '🏍️':
    case '🏍': return 'motorcycle';
    case '🥋': return 'judo';
    case '🛹': return 'skate';
    case '🏅': return 'triathlon';
    case '🧗': return 'climbing';
    case '🏸': return 'badminton';
    case '🤼': return 'wrestling';
    case '🐎': return 'equestrian';
    case '🚣': return 'rowing';
    case '🛶': return 'canoeing';
    case '⛵': return 'sailing';
    case '🤺': return 'fencing';
    case '🏹': return 'archery';
    case '🏋️':
    case '🏋': return 'weightlifting';
    case '⛷️':
    case '⛷': return 'alpine_skiing';
    case '🏂': return 'snowboard';
    case '♠️':
    case '♠': return 'poker';
    case '🎱': return 'snooker';
    case '🎯': return 'darts';
    case '♟️':
    case '♟': return 'chess';
    default: return null;
  }
}


function isCompetitionLine(line: string): boolean {
  return COMP_LINE_RE.test(line);
}

/** Horário válido de jogo: HH:MM entre 00:00 e 23:59. "00:00" explícito é
 *  válido (fim do dia esportivo); ausência/invalidade NÃO viram 00:00. */
export function isValidGameTime(time: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? "");
}

const CLOCK_EMOJI_RE = /[⏰🕐🕑🕒🕓🕔🕕🕖🕗🕘🕙🕚🕛]/;

/**
 * Extrai o horário de uma linha. Distingue três casos que antes colapsavam
 * em "00:00": horário válido, horário AUSENTE (game_time "") e horário
 * INVÁLIDO no texto (ex.: 25h70, 19h60, 9h5 após ⏰) — este último volta
 * como timeError bloqueante, nunca como um horário inventado.
 */
export function extractGameTime(
  line: string,
  opts: { allowShort?: boolean } = {},
): { game_time: string; timeError: string | null; found: boolean } {
  const full = line.match(/(\d{1,2})[hH:](\d{2})/);
  if (full) {
    const h = Number(full[1]);
    const min = Number(full[2]);
    if (h <= 23 && min <= 59) {
      return { game_time: `${full[1].padStart(2, "0")}:${full[2]}`, timeError: null, found: true };
    }
    return {
      game_time: "",
      timeError: `Horário inválido no texto: "${full[0]}" — corrija o horário para publicar`,
      found: true,
    };
  }
  // "⏰ 9h5" / "⏰ 19:5": parece horário, mas está malformado.
  if (CLOCK_EMOJI_RE.test(line)) {
    const malformed = line.match(/(\d{1,2})[hH:](\d)\b/);
    if (malformed) {
      return {
        game_time: "",
        timeError: `Horário inválido no texto: "${malformed[0]}" — corrija o horário para publicar`,
        found: true,
      };
    }
  }
  if (opts.allowShort !== false) {
    const short = line.match(/(\d{1,2})[hH]\b/);
    if (short) {
      const h = Number(short[1]);
      if (h <= 23) {
        return { game_time: `${short[1].padStart(2, "0")}:00`, timeError: null, found: true };
      }
      return {
        game_time: "",
        timeError: `Horário inválido no texto: "${short[0]}" — corrija o horário para publicar`,
        found: true,
      };
    }
  }
  return { game_time: "", timeError: null, found: false };
}

function parseCompAndTime(compLine: string) {
  let competition = "";
  let competition_detail = "";

  const cleaned = compLine.replace(/[🏆🎾🏎🏎️🥊🏀🏐🏒⚾🏉🏄🚴⛳🏊🏃🤸🤾🎮🥅🏈🏓🏖️🏍️🥋🛹🏅🧗🏸🤼🐎🚣🛶⛵🤺🏹🏋️⛷️🏂♠️🎱🎯♟️]/g, "");
  const beforeSlash = cleaned.split("/")[0].trim();

  const detailMatch = beforeSlash.match(/\(([^)]+)\)/);
  if (detailMatch) {
    competition_detail = detailMatch[1];
    competition = beforeSlash.replace(/\([^)]+\)/, "").trim();
  } else {
    competition = beforeSlash;
  }
  competition = competition.replace(/[⏰🕐🕑🕒🕓🕔🕕🕖🕗🕙🕚🕛📺]/g, "").trim();

  const { game_time, timeError, found } = extractGameTime(compLine);
  // "🏆 Liga 19h00" (sem barra): o horário não fica no nome da competição.
  if (found) competition = competition.replace(/\s*\d{1,2}[hH:]\d{2}\s*$/, "").trim();

  return { competition, competition_detail, game_time, timeError };
}

/** Strip markdown bold, residual emojis, surrogates, double spaces */
function cleanText(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")  // **bold** → bold
    .replace(/\*/g, "")                  // stray asterisks
    .replace(/[🏆🎾🏎️🏎🥊🏀🏐🏒⚾🏉🏄🚴⛳🏊🏃🤸🤾🎮🥅🏈🏓🏖️🏍️🥋🛹🏅🧗🏸🤼🐎🚣🛶⛵🤺🏹🏋️⛷️🏂♠️🎱🎯♟️📺⏰]/g, "") // residual sport/channel emojis
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")  // remove flag emojis (🇧🇷, 🇫🇷, etc.)
    .replace(/[\u{1F3F4}\u{E0067}-\u{E007F}]/gu, "") // remove subdivision flags
    .replace(/[\uD800-\uDFFF]/g, "")     // remove broken UTF-16 surrogates
    .replace(/\s{2,}/g, " ")             // double spaces
    .trim()
    // Texto do GPT às vezes termina a linha com "\" (quebra de linha
    // do markdown ao copiar). Sem isto, o "\" ia para o banco no fim
    // do nome do visitante — e aparecia na revisão e no site.
    .replace(/\\+$/, "");
}

/** Sanitize any string to be JSON-safe (remove surrogates + flag emojis) */
function sanitizeStr(s: string): string {
  return s
    .replace(/[\uD800-\uDFFF]/g, "")
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")
    .replace(/[\u{1F3F4}\u{E0067}-\u{E007F}]/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    // Mesmo motivo do cleanText: "\" final vindo da cópia do GPT.
    .replace(/\\+$/, "");
}

function cleanupGame(game: ParsedGame): ParsedGame {
  let away = game.away_team.trim();
  // Remove placeholder-only away teams
  if (/^[\?\-–—\s]*$/.test(away) || away.toLowerCase() === "tbd" || away.toLowerCase() === "a definir") {
    away = "";
  }

  let home = game.home_team.replace(/\s*x\s*\?\s*$/i, "").trim();

  home = cleanText(home);
  away = cleanText(away);
  const competition = cleanText(game.competition);
  const competition_detail = cleanText(game.competition_detail);

  return { ...game, home_team: home, away_team: away, competition, competition_detail };
}

/** Check if a line is a metadata line (🏆, 📍, ⏰, 📺) */
function isMetadataLine(line: string): boolean {
  return /^(?:🏆|🎾|🏎️|🏎|🥊|🏀|🏐|🏒|⚾|🏉|🏄|🚴|⛳|🏊|🏃|🤸|🤾|🎮|🥅|🏈|🏓|🏖️|🏖|🏍️|🏍|🥋|🛹|🏅|🧗|🏸|🤼|🐎|🚣|🛶|⛵|🤺|🏹|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟|📍|⏰|🕐|🕑|🕒|🕓|🕔|🕕|🕖|🕗|🕘|🕙|🕚|🕛|📺)/.test(line);
}

/** Check if a line is a section header (e.g. FUTEBOL, NBA, Brasileirão Feminino) */
function isSectionHeader(line: string, nextLine?: string): boolean {
  // Skip lines that are metadata
  if (isMetadataLine(line)) return false;
  // Skip date headers (handled separately)
  if (/(?:📅|🗓|🗓️|\*\*Dia|Dia)\s*\**\s*(?:Dia\s*)?\**\s*\d{1,2}\/\d{1,2}/i.test(line)) return false;
  // Skip lines with " x " (team matchups)
  if (/\sx\s/i.test(line)) return false;

  // All-caps text without metadata emoji → section header
  const stripped = line.replace(/[^a-zA-ZÀ-ÿ\s]/g, "").trim();
  if (stripped.length > 0 && stripped === stripped.toUpperCase()) return true;

  // Known section names (mixed case)
  const sectionPatterns = /^(FIFA Series|Amistosos? Internacion|Brasileir[aã]o|Copa Argentina|Liga das Na[çc][oõ]es|Superliga|LA Open|Miami Open|ATP|WTA|Horários de Brasília|AGENDA ESPORTIVA)/i;
  if (sectionPatterns.test(line)) {
    // Only a header if next line is NOT a metadata line (otherwise it's a game title)
    if (nextLine && isMetadataLine(nextLine)) return false;
    return true;
  }

  return false;
}

/** Split a channel list string by `,`, `/`, ` | `, ` e ` into individual channels.
 *  Respeita parênteses, para não quebrar "Globo (SP, MG)" em "Globo (SP" + "MG)".
 *  Ex: "Globo / Paramount+, ESPN e SporTV" -> ["Globo","Paramount+","ESPN","SporTV"] */
function splitChannels(raw: string): string[] {
  const parts: string[] = [];
  let buf = "";
  let depth = 0;
  for (const ch of raw) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === "/" || ch === "|")) {
      parts.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  parts.push(buf);

  return parts
    .flatMap((part) =>
      part.includes("(") ? [part] : part.split(/ e (?=[A-Za-z0-9])/)
    )
    .map((c) => c.trim())
    .filter(Boolean)
    .filter((c) => !isChannelFragment(c));
}

/** Collect metadata from lines following a game title */
function collectMetadata(lines: string[], startIdx: number): {
  competition: string;
  competition_detail: string;
  game_time: string;
  channels: string[];
  sport_type: SportType | null;
  tag_sport: SportType | null;
  unknown_sport_tags: string[];
  time_error: string | null;
  linesConsumed: number;
} {
  let competition = "";
  let competition_detail = "";
  // Sem horário no texto = "" (erro bloqueante na prévia), nunca "00:00".
  let game_time = "";
  let channels: string[] = [];
  let sport_type: SportType | null = null;
  let tag_sport: SportType | null = null;
  const unknown_sport_tags: string[] = [];
  let time_error: string | null = null;
  let consumed = 0;

  let j = startIdx;
  while (j < lines.length && isMetadataLine(lines[j])) {
    // Stop if this line is actually a section header (e.g. "🏀 BASQUETE"),
    // not a metadata line for the current game.
    if (detectSectionHeaderSport(lines[j])) break;
    // Tag explícita `#esporte` tem prioridade máxima e é removida do texto.
    // Tag desconhecida também sai do texto, mas fica registrada para o
    // aviso visível na prévia (não cai em futebol em silêncio).
    const tagged = parseSportTag(lines[j]);
    if (tagged) tag_sport = tagged;
    const lineUnknownTags = extractUnknownSportTags(lines[j]);
    for (const t of lineUnknownTags) {
      if (!unknown_sport_tags.includes(t)) unknown_sport_tags.push(t);
    }
    const ml = tagged || lineUnknownTags.length ? stripSportTags(lines[j]) : lines[j];

    // 🏆 or sport emoji → competition line
    if (/^(?:🏆|🎾|🏎️|🏎|🥊|🏀|🏐|🏒|⚾|🏉|🏄|🚴|⛳|🏊|🏃|🤸|🤾|🎮|🥅|🏈|🏓|🏖️|🏖|🏍️|🏍|🥋|🛹|🏅|🧗|🏸|🤼|🐎|🚣|🛶|⛵|🤺|🏹|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟)/.test(ml)) {
      sport_type = detectSportFromEmoji(ml);

      const cleaned = ml.replace(/^(?:🏆|🎾|🏎️|🏎|🥊|🏀|🏐|🏒|⚾|🏉|🏄|🚴|⛳|🏊|🏃|🤸|🤾|🎮|🥅|🏈|🏓|🏖️|🏖|🏍️|🏍|🥋|🛹|🏅|🧗|🏸|🤼|🐎|🚣|🛶|⛵|🤺|🏹|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟)\s*/, "").trim();
      // Check if this line also has time (old format: 🏆 Comp / ⏰ 19h00).
      // Sem o emoji de relógio, só aceita HHhMM/HH:MM completo (não "24h"
      // de "24h de Le Mans" como horário curto).
      const compTime = extractGameTime(ml, { allowShort: CLOCK_EMOJI_RE.test(ml) });
      if (CLOCK_EMOJI_RE.test(ml) || compTime.found) {
        const parsed = parseCompAndTime(ml);
        competition = parsed.competition;
        competition_detail = parsed.competition_detail;
        if (compTime.found) {
          game_time = compTime.game_time;
          time_error = compTime.timeError;
        }
      } else {
        // Competition only — may have detail in parentheses
        const detailMatch = cleaned.match(/\(([^)]+)\)/);
        if (detailMatch) {
          competition_detail = detailMatch[1];
          competition = cleaned.replace(/\([^)]+\)/, "").trim();
        } else {
          competition = cleaned;
        }
      }
      // Also check if line has 📺 (old format all-in-one)
      if (/📺/.test(ml)) {
        const afterTv = ml.split("📺").pop() || "";
        channels = splitChannels(afterTv);
      }
    }
    // 📍 → competition detail
    else if (/^📍/.test(ml)) {
      competition_detail = ml.replace(/^📍\s*/, "").trim();
    }
    // ⏰ or clock emoji → time
    else if (/^(?:⏰|🕐|🕑|🕒|🕓|🕔|🕕|🕖|🕗|🕘|🕙|🕚|🕛)/.test(ml)) {
      const t = extractGameTime(ml);
      if (t.found) {
        game_time = t.game_time;
        time_error = t.timeError;
      }
      // Linha de relógio sem horário legível (ex.: "⏰ a definir"):
      // game_time segue "" → erro bloqueante "sem horário" na prévia.
    }
    // 📺 → channels
    else if (/^📺/.test(ml)) {
      const afterTv = ml.replace(/^📺\s*/, "");
      channels = splitChannels(afterTv);
    }

    consumed++;
    j++;
  }

  return { competition, competition_detail, game_time, channels, sport_type, tag_sport, unknown_sport_tags, time_error, linesConsumed: consumed };
}

// ============================================================
// FORMAT C — inline pre-processor
// Converts WhatsApp messages that look like:
//   🏀 Basquete — Jogos do Dia (09/05)
//   WNBA
//   Dallas Wings x Indiana Fever — ESPN 3 — 14:00
// into the canonical Format A that parseScheduleText already understands.
// ============================================================

const EM_DASH_SPLIT_RE = /\s+[—–]\s+/;
const EM_DASH_TEST_RE = /\s+[—–]\s+/;
const SECTION_DATE_RE = /\((\d{1,2})\/(\d{1,2})\)/;
const TIME_TOKEN_RE = /^(\d{1,2})[h:](\d{1,2})$/;
const TIME_ANYWHERE_RE = /\b(\d{1,2})[h:](\d{2})\b/;

const KNOWN_SUBSECTIONS_RE =
  /^(WNBA|NBA|NBB|NBL|EuroLeague|MotoGP|Moto2|Moto3|F1|Fórmula 1|Formula 1|IndyCar|Stock Car|NASCAR|Formula E|Motocross|MXGP|Superbike|UFC|Bellator|PFL|Boxe|Boxing|MMA|ATP|WTA|Six Kings Slam|PGA Tour|LPGA|Italian Open|Roland Garros|Wimbledon|US Open|Australian Open|Masters|Diamond League|Atletismo|Maratona|LNF|CBFS|Futsal|Handebol|EHF|Superliga|CBLOL|LoL|CS2|CS:GO|Valorant|Free Fire|NFL|Super Bowl|College Football|Futebol Americano|WTT|Tênis de Mesa|Elite16|Beach Pro Tour|Vôlei de Praia|SLS|Street League|Skate|Ironman|WTCS|Triatlo|IFSC|Escalada|BWF|Badminton|Taekwondo|Karatê|Wrestling|Hipismo|Remo|Canoagem|Vela|Esgrima|Tiro com Arco|Levantamento de Peso|Esqui Alpino|Snowboard|Padel|Beach Tennis|Pôquer|Sinuca|Dardos|Xadrez|Brasileir[aã]o(?: Feminino)?|Champions League|Premier League|La Liga|Bundesliga|Serie A|Libertadores|Sul-Americana|Copa do Brasil|Eurocopa|Liga das Na[çc][oõ]es)$/i;

const SPORT_EMOJI_LIST = ["🏀", "🎾", "🏎️", "🏎", "🥊", "🏐", "🏒", "⚾", "🏉", "🏄", "🚴", "⛳", "🏊", "🏃", "🤸", "🤾", "🎮", "🥅", "🏈", "🏓", "🏖️", "🏖", "🏍️", "🏍", "🥋", "🛹", "🏅", "🧗", "🏸", "🤼", "🐎", "🚣", "🛶", "⛵", "🤺", "🏹", "🏋️", "🏋", "⛷️", "⛷", "🏂", "♠️", "♠", "🎱", "🎯", "♟️", "♟", "🏆", "🏁", "⚽"];


function startsWithSportEmoji(s: string): { emoji: string; rest: string } | null {
  for (const e of SPORT_EMOJI_LIST) {
    if (s.startsWith(e)) return { emoji: e, rest: s.slice(e.length).trim() };
  }
  return null;
}

function normalizeSportEmoji(e: string): string {
  // Map flag/automobilismo emoji to the canonical 🏎️
  if (e === "🏁" || e === "🏎") return "🏎️";
  if (e === "⚽") return "🏆";
  return e;
}

export function preprocessInlineFormatC(text: string): string {
  return preprocessInlineFormatCInternal(text).text;
}

function preprocessInlineFormatCInternal(text: string): { text: string; ignoredLines: IgnoredImportLine[] } {
  const rawLines = text.split("\n");
  const out: string[] = [];
  const ignoredLines: IgnoredImportLine[] = [];

  let currentSportEmoji = "🏆";
  let currentCompetition = "";
  let currentEvent = "";
  let currentDetail = "";
  let lastDateEmitted = "";
  let producedAnyGame = false;

  const emitDateIfNeeded = (dayMonth: string) => {
    if (lastDateEmitted !== dayMonth) {
      if (out.length > 0) out.push("");
      out.push(`📅**Dia ${dayMonth}**`);
      out.push("");
      lastDateEmitted = dayMonth;
    }
  };

  for (let li = 0; li < rawLines.length; li++) {
    const raw = rawLines[li];
    const line = raw.trim();
    // Next non-empty line (lookahead), used to tell an event title from a section header
    let nextNonEmpty = "";
    for (let k = li + 1; k < rawLines.length; k++) {
      const cand = rawLines[k].trim();
      if (cand) { nextNonEmpty = cand; break; }
    }
    if (!line) {
      out.push("");
      continue;
    }

    // Strip dividers and WhatsApp footer noise — registrados, não silenciosos
    if (/^[-—–=*_]{3,}$/.test(line)) {
      ignoredLines.push({ line, reason: "Linha divisória descartada" });
      continue;
    }
    if (/^📞/.test(line)) {
      ignoredLines.push({ line, reason: "Rodapé/contato (📞) descartado — não é um jogo" });
      continue;
    }

    // Section header with leading sport emoji (may carry a date in parens)
    // e.g. "🏀 Basquete — Jogos do Dia (09/05)" or "🥊 Combate"
    const sport = startsWithSportEmoji(line);
    const isFormatALikeMeta = isMetadataLine(line);
    const lineWithoutDate = line.replace(SECTION_DATE_RE, "");
    const looksLikeSectionHeader =
      !!sport &&
      !TIME_ANYWHERE_RE.test(line) &&
      !lineWithoutDate.includes("/") &&
      !/\sx\s/i.test(line) &&
      (EM_DASH_TEST_RE.test(line) || SECTION_DATE_RE.test(line) || sport.rest.length <= 30);

    if (looksLikeSectionHeader && sport) {
      currentSportEmoji = normalizeSportEmoji(sport.emoji);
      const dateM = line.match(SECTION_DATE_RE);
      if (dateM) {
        const day = dateM[1].padStart(2, "0");
        const month = dateM[2].padStart(2, "0");
        emitDateIfNeeded(`${day}/${month}`);
      }
      const headerName = sport.rest.split(EM_DASH_SPLIT_RE)[0].replace(/\s*\(.*?\)\s*/g, "").trim();
      currentCompetition = headerName;
      currentEvent = headerName;
      currentDetail = "";
      continue;
    }

    // Pass Format A metadata lines through untouched
    if (isFormatALikeMeta) {
      out.push(line);
      continue;
    }

    // Inline em-dash lines = Format C candidates
    if (EM_DASH_TEST_RE.test(line)) {
      const parts = line.split(EM_DASH_SPLIT_RE).map((p) => p.trim()).filter(Boolean);

      // Time as the LAST segment
      const last = parts[parts.length - 1];
      const lastTime = last.match(TIME_TOKEN_RE);

      if (lastTime && parts.length >= 2) {
        const time = `${lastTime[1].padStart(2, "0")}h${lastTime[2]}`;
        const middle = parts.slice(0, -1);

        let title = middle[0];
        let detail = "";
        let channel = "";

        if (middle.length >= 2) {
          channel = middle[middle.length - 1];
          if (middle.length >= 3) {
            detail = middle.slice(1, -1).join(" — ");
          }
        } else {
          // Only [title, time] — no channel info
          channel = "";
        }

        const isMatch = /\sx\s/i.test(title);
        const compName = currentCompetition || (isMatch ? "" : title);
        const compFull = detail ? (compName ? `${compName} (${detail})` : `(${detail})`) : compName;

        out.push(title);
        const compLine = compFull
          ? `${currentSportEmoji} ${compFull} / ⏰ ${time}`
          : `${currentSportEmoji} ⏰ ${time}`;
        out.push(compLine);
        if (channel) out.push(`📺 ${channel}`);
        out.push("");

        if (!isMatch) currentEvent = title;
        producedAnyGame = true;
        continue;
      }

      // Time as the FIRST segment, e.g. "06:00 — ESPN 2"
      const firstTime = parts[0].match(TIME_TOKEN_RE);
      if (firstTime && parts.length >= 2 && currentEvent) {
        const time = `${firstTime[1].padStart(2, "0")}h${firstTime[2]}`;
        const channel = parts.slice(1).join(" — ");
        out.push(currentEvent);
        const baseComp = currentCompetition || currentEvent;
        const compFull = currentDetail ? `${baseComp} (${currentDetail})` : baseComp;
        out.push(`${currentSportEmoji} ${compFull} / ⏰ ${time}`);
        out.push(`📺 ${channel}`);
        out.push("");
        producedAnyGame = true;
        continue;
      }

      // Confronto com travessão e SEM horário (ex.: "A x B — ESPN"): vira
      // jogo sem horário (erro bloqueante na prévia), em vez de sumir como
      // se fosse cabeçalho de competição.
      if (!TIME_ANYWHERE_RE.test(line) && /\sx\s/i.test(parts[0])) {
        out.push(parts[0]);
        out.push(currentCompetition ? `${currentSportEmoji} ${currentCompetition}` : currentSportEmoji);
        if (parts.length >= 2) out.push(`📺 ${parts[parts.length - 1]}`);
        out.push("");
        producedAnyGame = true;
        continue;
      }

      // Em-dash line with no time → competition / event header with detail
      // e.g. "PGA Tour — Terceira Rodada"
      // BUT: when the next line is a metadata line (🏎️ MotoGP / ⏰ 07h50),
      // this em-dash line is the EVENT TITLE — keep it, don't swallow it.
      if (!TIME_ANYWHERE_RE.test(line)) {
        if (isMetadataLine(nextNonEmpty)) {
          out.push(line);
          currentEvent = parts[0];
          continue;
        }
        currentCompetition = parts[0];
        currentEvent = parts[0];
        currentDetail = parts.slice(1).join(" — ");
        continue;
      }
    }

    // Plain subsection competition (no separator, no time, no " x ")
    // Skipped when the next line is metadata — then this line is the event title.
    if (!EM_DASH_TEST_RE.test(line) && !/\sx\s/i.test(line) && !TIME_ANYWHERE_RE.test(line) && !isMetadataLine(nextNonEmpty)) {
      // Known competition or short-ish title-case label
      const isKnown = KNOWN_SUBSECTIONS_RE.test(line);
      const looksLikeLabel = line.length <= 40 && /^[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9 .'+\-/]*$/.test(line);
      if (isKnown || looksLikeLabel) {
        currentCompetition = line.replace(/^[#*\s]+/, "").trim();
        currentEvent = currentCompetition;
        currentDetail = "";
        continue;
      }
    }

    // Default: keep line as-is
    out.push(line);
  }

  // If no Format C games were produced, return the original text unchanged
  // so we don't risk breaking pure Format A inputs (e as linhas "ignoradas"
  // do pré-processamento não valem: o parser principal relê o texto todo).
  return producedAnyGame
    ? { text: out.join("\n"), ignoredLines }
    : { text, ignoredLines: [] };
}

/**
 * Some AI outputs (ChatGPT/Gemini copy-paste) collapse a 3-line event
 * into a single line:
 *   "Moto3 — GP (TL1) 🏎️ MotoGP / ⏰ 03h55 📺 ESPN 4"
 * This expands such lines back into the canonical 3-line format
 * that parseScheduleText understands.
 */
const SPORT_META_EMOJI_RE = /([🏆⚽🏀🥊🏐🎾⚾🏉🏒🏄🚴⛳🏊🏃🤸🤾🎮🥅🏈🏓🥋🛹🏅🧗🏸🤼🐎🚣🛶⛵🤺🏹]|🏎️|🏎|🏖️|🏖|🏍️|🏍|🏋️|🏋|⛷️|⛷|🏂|♠️|♠|🎱|🎯|♟️|♟)/u;

export function explodeSingleLineEvents(text: string): string {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) { out.push(raw); continue; }

    // Must contain ⏰ + HHhMM AND 📺 AND a sport emoji on the SAME line.
    const hasTime = /⏰\s*\d{1,2}h\d{2}/.test(line);
    const hasTv = /📺/.test(line);
    const sportEmojiMatch = line.match(SPORT_META_EMOJI_RE);
    if (!hasTime || !hasTv || !sportEmojiMatch) { out.push(raw); continue; }

    // Find split points: emoji of competition (start of metadata), 📺 (channels)
    const sportIdx = line.indexOf(sportEmojiMatch[0]);
    const tvIdx = line.indexOf("📺");
    // Sanity: order should be title ... sportEmoji ... ⏰ ... 📺
    if (sportIdx <= 0 || tvIdx <= sportIdx) { out.push(raw); continue; }

    const title = line.slice(0, sportIdx).trim().replace(/[\s—-]+$/, "");
    const meta = line.slice(sportIdx, tvIdx).trim();
    const tv = line.slice(tvIdx).trim();
    if (!title || !meta || !tv) { out.push(raw); continue; }

    out.push(title);
    out.push(meta);
    out.push(tv);
    out.push("");
  }
  return out.join("\n");
}

/**
 * Resolve um dia/mês do texto ("02/01") para uma data real, ancorado na
 * data selecionada (referência): escolhe o ano (anterior/atual/seguinte)
 * cuja data fica mais perto da referência — é o que faz "02/01" colado no
 * fim de dezembro cair no ano seguinte, e "30/12" colado no início de
 * janeiro cair no ano anterior. Data impossível (31/02, 31/04…) NÃO rola
 * para o mês seguinte: volta erro bloqueante. Ano explícito no texto
 * (02/01/2027) é respeitado como está.
 */
export function resolveScheduleDate(
  day: number,
  month: number,
  referenceDate: string,
  explicitYear?: number,
): { date: string | null; error: string | null } {
  const label = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}${explicitYear ? `/${explicitYear}` : ""}`;
  const invalid = {
    date: null,
    error: `Data inválida no texto: ${label} — corrija a data para publicar`,
  };
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12 || day < 1 || day > 31) {
    return invalid;
  }
  const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const fmt = (y: number) =>
    `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  if (explicitYear) {
    return day <= daysInMonth(explicitYear, month) ? { date: fmt(explicitYear), error: null } : invalid;
  }

  const refMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDate ?? "");
  const ref = refMatch
    ? Date.UTC(Number(refMatch[1]), Number(refMatch[2]) - 1, Number(refMatch[3]))
    : Date.now();
  const refYear = new Date(ref).getUTCFullYear();

  let best: { date: string; diff: number } | null = null;
  for (const year of [refYear - 1, refYear, refYear + 1]) {
    if (day > daysInMonth(year, month)) continue;
    const diff = Math.abs(Date.UTC(year, month - 1, day) - ref);
    if (!best || diff < best.diff) best = { date: fmt(year), diff };
  }
  return best ? { date: best.date, error: null } : invalid;
}

/** Data YYYY-MM-DD real (não 2026-02-31)? */
export function isValidDateString(dateStr: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr ?? "");
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

export function parseScheduleText(
  text: string,
  fallbackDate: string,
): ParsedGame[] {
  return parseScheduleTextDetailed(text, fallbackDate).games;
}

/** Igual ao parseScheduleText, mas também devolve cada linha descartada
 *  com o motivo, para a prévia mostrar o que não virou jogo. */
export function parseScheduleTextDetailed(
  text: string,
  fallbackDate: string,
): ParseScheduleResult {
  // Normalize Unicode to avoid invisible chars (NBSP, ZWJ, BOM) breaking regex boundaries
  const normalized = text
    .normalize("NFKC")
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ");
  const exploded = explodeSingleLineEvents(normalized);
  const { text: preprocessed, ignoredLines } = preprocessInlineFormatCInternal(exploded);
  const lines = preprocessed.split("\n").map((l) => l.trim()).filter(Boolean);
  const games: ParsedGame[] = [];
  let currentDate = fallbackDate;
  let currentDateError: string | null = null;
  let currentSectionSport: SportType | null = null;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Date detection
    const dateMatch = line.match(/(?:📅|📺|🗓|🗓️|\*\*Dia|Dia)\s*\**\s*(?:Dia\s*)?\**\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/i);
    if (dateMatch) {
      const explicitYear = dateMatch[3]
        ? Number(dateMatch[3]) < 100 ? 2000 + Number(dateMatch[3]) : Number(dateMatch[3])
        : undefined;
      const resolved = resolveScheduleDate(Number(dateMatch[1]), Number(dateMatch[2]), fallbackDate, explicitYear);
      if (resolved.date) {
        currentDate = resolved.date;
        currentDateError = null;
      } else {
        // Data impossível: os jogos abaixo nascem bloqueados (e a linha
        // aparece na lista de problemas), em vez de rolarem em silêncio
        // para outra data. A data de destino só serve de exibição.
        currentDate = fallbackDate;
        currentDateError = resolved.error;
        ignoredLines.push({ line, reason: `${resolved.error} — os jogos abaixo ficam bloqueados até corrigir` });
      }
      i++;
      continue;
    }

    // Date detection for "SEXTA 27/03" style headers
    const headerDateMatch = line.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (headerDateMatch && !isMetadataLine(line) && !/\sx\s/i.test(line)) {
      const nextLine = i + 1 < lines.length ? lines[i + 1] : "";
      if (!isMetadataLine(nextLine)) {
        const explicitYear = headerDateMatch[3]
          ? Number(headerDateMatch[3]) < 100 ? 2000 + Number(headerDateMatch[3]) : Number(headerDateMatch[3])
          : undefined;
        const resolved = resolveScheduleDate(Number(headerDateMatch[1]), Number(headerDateMatch[2]), fallbackDate, explicitYear);
        if (resolved.date) {
          currentDate = resolved.date;
          currentDateError = null;
        } else {
          currentDate = fallbackDate;
          currentDateError = resolved.error;
          ignoredLines.push({ line, reason: `${resolved.error} — os jogos abaixo ficam bloqueados até corrigir` });
        }
        i++;
        continue;
      }
    }

    const nextLine = i + 1 < lines.length ? lines[i + 1] : "";

    // Sport-emoji + ALL-CAPS label (e.g. "🏐 VÔLEI DE PRAIA") — set section sport.
    // Runs BEFORE isMetadataLine-based checks so these aren't discarded as metadata.
    const emojiSectionSport = detectSectionHeaderSport(line);
    if (emojiSectionSport) {
      currentSectionSport = emojiSectionSport;
      i++;
      continue;
    }

    // Capture section header sport and skip
    if (isSectionHeader(line, nextLine)) {
      currentSectionSport = detectSportType(line, "");
      i++;
      continue;
    }

    // Skip placeholder lines emitted by the AI when a section has no games.
    // e.g. "Nenhum jogo identificado na imagem.", "Nenhum evento identificado",
    // "Sem jogos hoje", "Nenhuma partida identificada", etc.
    if (/^(?:nenhum[ao]?\s+\S+\s+identificad[ao]|sem\s+jogos?|sem\s+partidas?|sem\s+eventos?|nada\s+identificad[ao])/i.test(line)) {
      ignoredLines.push({ line, reason: "Linha de \"nenhum jogo identificado\" descartada" });
      i++;
      continue;
    }

    // Check if this line is a game/event title (has metadata lines following)
    const hasMetadataAfter = i + 1 < lines.length && isMetadataLine(lines[i + 1]);
    // Also support old format: line with " x " followed by comp+time line
    const isOldFormatTeamLine = /\sx\s/i.test(line) && isCompetitionLine(nextLine);

    if (hasMetadataAfter || isOldFormatTeamLine) {
      // Parse teams
      let home_team = "";
      let away_team = "";
      let is_womens = false;

      // Tag `#esporte` pode vir no título também — captura e remove.
      // Tag desconhecida sai do título, mas fica registrada p/ o aviso.
      const titleTag = parseSportTag(line);
      const titleUnknownTags = extractUnknownSportTags(line);
      const titleLine = titleTag || titleUnknownTags.length ? stripSportTags(line) : line;

      if (/\sx\s/i.test(titleLine)) {
        const teamParts = titleLine.split(/\sx\s/i).map((t) => t.trim());
        home_team = teamParts[0] || "";
        away_team = teamParts[1] || "";
        is_womens = /\(F\)/i.test(titleLine);
      } else {
        home_team = titleLine;
        is_womens = /\(F\)/i.test(titleLine);
      }

      // Collect metadata from following lines
      const meta = collectMetadata(lines, i + 1);

      // For old format compatibility: if no metadata lines consumed but nextLine is comp line
      if (meta.linesConsumed === 0 && isCompetitionLine(nextLine)) {
        const nextTag = parseSportTag(nextLine);
        const nextUnknownTags = extractUnknownSportTags(nextLine);
        const nextClean = nextTag || nextUnknownTags.length ? stripSportTags(nextLine) : nextLine;
        if (nextTag) meta.tag_sport = nextTag;
        for (const t of nextUnknownTags) {
          if (!meta.unknown_sport_tags.includes(t)) meta.unknown_sport_tags.push(t);
        }
        const parsed = parseCompAndTime(nextClean);
        meta.competition = parsed.competition;
        meta.competition_detail = parsed.competition_detail;
        meta.game_time = parsed.game_time;
        meta.time_error = parsed.timeError;
        meta.sport_type = detectSportFromEmoji(nextClean);
        meta.linesConsumed = 1;
        // Check channel line
        const channelLine = i + 2 < lines.length ? lines[i + 2] : "";
        if (channelLine.includes("📺")) {
          const afterTv = channelLine.split("📺").pop() || "";
          meta.channels = splitChannels(afterTv);
          meta.linesConsumed = 2;
        }
      }

      // Rede de segurança: título no formato compacto "Atletismo / 13h00" ou
      // "Evento - 13h00" — extrai o horário do título e o remove do nome.
      if (!meta.game_time && !meta.time_error) {
        const inlineTime = home_team.match(/[\/\-–—\s]\s*(\d{1,2})[hH:](\d{2})\s*$/);
        if (inlineTime) {
          const t = extractGameTime(inlineTime[0]);
          meta.game_time = t.game_time;
          meta.time_error = t.timeError;
          home_team = home_team.slice(0, inlineTime.index).replace(/[\s\/\-–—]+$/, "").trim();
        }
      }


      // Use detectSportType with competition + team names for accurate detection
      const autoSport = detectSportType(
        meta.competition || "",
        `${home_team} ${away_team}`
      );
      // Prioridade: tag explícita #esporte > emoji do jogo (não-genérico) >
      // section header explícito > regex auto > football.
      const tagSport = titleTag ?? meta.tag_sport;
      let sportSource: ParsedGame["sportSource"] = "padrão";
      let finalSport: SportType;
      if (tagSport) {
        finalSport = tagSport;
        sportSource = "tag";
      } else if (meta.sport_type && meta.sport_type !== 'football') {
        finalSport = meta.sport_type;
        sportSource = "emoji";
      } else if (currentSectionSport) {
        finalSport = currentSectionSport;
        sportSource = "seção";
      } else if (autoSport !== 'football') {
        finalSport = autoSport;
        sportSource = "texto";
      } else {
        finalSport = 'football';
        sportSource = meta.sport_type === 'football' ? "emoji" : "padrão";
      }

      // Sem competição declarada → herda o rótulo do esporte (ex.: "Atletismo")
      if (!meta.competition.trim()) {
        meta.competition = SPORT_LABEL[finalSport] || "";
      }


      // Dia esportivo: a data gravada é sempre o dia da programação, sem
      // ajuste. Só o jogo das 00:00 acontece no FIM desse dia (D+1 no
      // relógio) — o instante efetivo é calculado em getGameTimestamp
      // (gameUtils), não mudando a data aqui.
      const gameDate = currentDate;

      const parseErrors: string[] = [];
      if (meta.time_error) parseErrors.push(meta.time_error);
      if (currentDateError) parseErrors.push(currentDateError);
      const unknownSportTags = [...new Set([...titleUnknownTags, ...meta.unknown_sport_tags])];

      games.push(cleanupGame({
        home_team, away_team,
        competition: meta.competition,
        competition_detail: meta.competition_detail,
        game_time: meta.game_time,
        channels: meta.channels,
        is_womens, date: gameDate, selected: true,
        sport_type: finalSport,
        sportSource,
        ...(parseErrors.length ? { parseErrors } : {}),
        ...(unknownSportTags.length ? { unknownSportTags } : {}),
      }));

      i += 1 + meta.linesConsumed;
      continue;
    }

    // Nada some em silêncio: linha que não virou jogo/data/seção é
    // reportada na prévia com o motivo.
    ignoredLines.push({
      line,
      reason: isMetadataLine(line)
        ? "Linha de competição/horário/canal sem jogo correspondente acima — ignorada"
        : /\sx\s/i.test(line)
          ? "Confronto sem linhas de competição/horário/canal abaixo — não virou jogo"
          : "Linha não reconhecida como jogo, data ou seção — ignorada",
    });
    i++;
  }

  return { games, ignoredLines };
}

function formatDatePt(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

export interface PreviewRow {
  key: string;
  teams: string;
  /** Programming day (stored date) as YYYY-MM-DD. */
  date: string;
  gameTime: string;
  /** Effective (sports-day) start instant as "DD/MM HH:mm" — D+1 for dawn games. */
  effectiveLabel: string;
  isDawn: boolean;
  /** Erro bloqueante (sem horário, horário/data inválidos) ou null. */
  error: string | null;
}

/**
 * Rows for the pre-"Processar" preview: detected games sorted by their
 * EFFECTIVE start instant (dawn games last, in sequence), each with the
 * programming date/time and the effective datetime, so the admin sees
 * before processing that e.g. a 00:00 game on 07/11 is worth 08/11 00:00.
 */
export function buildPreviewRows(games: ParsedGame[]): PreviewRow[] {
  return sortByEffectiveStart(games).map((g, i) => ({
    key: `${g.date}|${g.game_time}|${g.home_team}|${g.away_team}|${i}`,
    teams: g.away_team ? `${g.home_team} x ${g.away_team}` : g.home_team,
    date: g.date,
    gameTime: g.game_time || "—",
    effectiveLabel: isValidGameTime(g.game_time) ? formatEffectiveGameDateTime(g.date, g.game_time) : "—",
    isDawn: g.game_time === "00:00",
    error: getBlockingErrors(g)[0] ?? null,
  }));
}

export type WarningCtx = {
  knownChannel?: (name: string) => boolean;
  hasLogo?: (name: string) => boolean;
  /** Nome oficial resolvido (ou o mesmo texto quando desconhecido). */
  resolveName?: (name: string) => string;
  existingKeys?: Set<string>;
  textDupKeys?: Set<string>;
};

export type GameWarning = { code: string; label: string; level: "warn" | "error" | "info"; channels?: string[] };

/**
 * Erros BLOQUEANTES do jogo: enquanto houver um, o jogo selecionado não
 * publica (o checkbox "revisei os alertas" não libera erro). Corrigir o
 * campo, desmarcar ou remover o jogo destrava.
 */
export function getBlockingErrors(game: ParsedGame): string[] {
  const errors: string[] = [...(game.parseErrors ?? [])];
  const hasTimeError = errors.some((e) => /horário/i.test(e));
  if (!game.game_time && !hasTimeError) {
    errors.push("Sem horário — informe o horário para publicar");
  } else if (game.game_time && !isValidGameTime(game.game_time) && !hasTimeError) {
    errors.push(`Horário inválido: "${game.game_time}" — corrija o horário para publicar`);
  }
  if (!isValidDateString(game.date) && !errors.some((e) => /data/i.test(e))) {
    errors.push(`Data inválida: "${game.date}" — corrija a data para publicar`);
  }
  return errors;
}

/** Get validation warnings for a parsed game */
export function getGameWarnings(game: ParsedGame, ctx: WarningCtx = {}): GameWarning[] {
  const warnings: GameWarning[] = [];
  const sport = game.sport_type || detectSportType(game.competition, `${game.home_team} ${game.away_team}`);

  for (const label of getBlockingErrors(game)) {
    warnings.push({
      code: /data/i.test(label) ? "invalid-date" : /inválido/i.test(label) ? "invalid-time" : "no-time",
      label,
      level: "error",
    });
  }
  if (isValidGameTime(game.game_time) && isDawnGame(game.game_time)) {
    // Dia esportivo: a madrugada vale o fim do dia da programação.
    const effDate = getEffectiveGameDate(game.date, game.game_time);
    const [, m, d] = effDate.split("-");
    warnings.push({ code: "dawn", label: `🌙 ${game.game_time} (madrugada) — fim do dia: acontece em ${d}/${m} às ${game.game_time} (Brasília), por último na lista`, level: "warn" });
  }

  if (!game.channels.length) {
    warnings.push({ code: "no-channel", label: "Sem canal", level: "warn" });
  } else if (ctx.knownChannel) {
    const unknown = game.channels.filter((c) => !ctx.knownChannel!(c));
    if (unknown.length) {
      warnings.push({ code: "unknown-channel", label: `Canal desconhecido: ${unknown.join(", ")}`, level: "warn", channels: unknown });
    }
    if (ctx.resolveName) {
      const renamed = game.channels
        .filter((c) => !unknown.includes(c))
        .map((c) => [c, ctx.resolveName!(c)] as const)
        .filter(([a, b]) => a.trim() !== b);
      if (renamed.length) {
        warnings.push({ code: "normalized-channel", label: `Canal normalizado: ${renamed.map(([a, b]) => `${a} → ${b}`).join(", ")}`, level: "info" });
      }
    }
    if (ctx.hasLogo) {
      const noLogo = game.channels.filter((c) => !unknown.includes(c) && !ctx.hasLogo!(c));
      if (noLogo.length) {
        warnings.push({ code: "nologo-channel", label: `Canal sem logo: ${noLogo.map((c) => ctx.resolveName?.(c) ?? c).join(", ")}`, level: "warn" });
      }
    }
  }

  if (!game.competition) warnings.push({ code: "no-comp", label: "Sem competição", level: "warn" });

  if (game.sportSource === "texto" || game.sportSource === "padrão") {
    warnings.push({ code: "sport", label: `Esporte suspeito (${SPORT_LABEL[sport] ?? sport})`, level: "warn" });
  }

  if (game.unknownSportTags?.length) {
    warnings.push({
      code: "unknown-sport-tag",
      label: `Tag de esporte desconhecida: ${game.unknownSportTags.join(", ")} — ficou como ${SPORT_LABEL[sport] ?? sport}, confira o esporte`,
      level: "warn",
    });
  }

  if (game.away_team && isNonAdversarial(sport)) {
    warnings.push({ code: "vs", label: `"x" indevido em evento único`, level: "warn" });
  }

  const key = gameKey(game);
  if (ctx.textDupKeys?.has(key)) warnings.push({ code: "dup-text", label: "Duplicado no texto", level: "warn" });
  if (ctx.existingKeys?.has(key)) warnings.push({ code: "dup-db", label: "Já publicado", level: "warn" });

  return warnings;
}

function generateWhatsAppSummary(games: ParsedGame[]): string {
  const selected = games.filter((g) => g.selected);
  if (selected.length === 0) return "";

  // Group by date, then by sport
  const byDate: Record<string, ParsedGame[]> = {};
  for (const g of selected) {
    if (!byDate[g.date]) byDate[g.date] = [];
    byDate[g.date].push(g);
  }

  const lines: string[] = [];
  const sortedDates = Object.keys(byDate).sort();

  for (const date of sortedDates) {
    const [, m, d] = date.split("-");
    lines.push(`📅 Programação ${d}/${m}`);
    lines.push("");

    const dateGames = byDate[date];
    const bySport: Record<string, ParsedGame[]> = {};
    for (const g of dateGames) {
      const sport = g.sport_type || detectSportType(g.competition, `${g.home_team} ${g.away_team}`);
      if (!bySport[sport]) bySport[sport] = [];
      bySport[sport].push(g);
    }

    for (const [sport, sportGames] of Object.entries(bySport)) {
      const emoji = SPORT_EMOJI[sport as SportType] || "⚽";
      const label = SPORT_LABEL[sport as SportType] || sport.toUpperCase();
      lines.push(`${emoji} ${label.toUpperCase()}`);

      // Sort by time
      const sorted = [...sportGames].sort((a, b) => a.game_time.localeCompare(b.game_time));
      for (const g of sorted) {
        const matchLine = g.away_team
          ? `${g.game_time} — ${g.home_team} x ${g.away_team}`
          : `${g.game_time} — ${g.home_team}`;
        lines.push(matchLine);

        const details: string[] = [];
        if (g.competition) details.push(`🏆 ${g.competition}${g.competition_detail ? ` · ${g.competition_detail}` : ""}`);
        if (g.channels.length > 0) details.push(`📺 ${g.channels.join(", ")}`);
        if (details.length > 0) lines.push(details.join(" | "));
        lines.push("");
      }
    }
  }

  return lines.join("\n").trim();
}

export interface ProgramacaoTextoProps {
  /** Programming date, controlled by AdminProgramacao so the paste flow and
   * the published list (DailyGamesManager) share one date. Uncontrolled
   * (own state) when omitted. */
  selectedDate?: string;
  onSelectedDateChange?: (date: string) => void;
}

export const ProgramacaoTexto = ({ selectedDate: controlledDate, onSelectedDateChange }: ProgramacaoTextoProps = {}) => {
  const { user } = useAuth();
  const { data: channelMappings } = useChannelMappings();
  const today = getLocalDateString();
  const [text, setText] = useState("");
  const [internalDate, setInternalDate] = useState(today);
  const selectedDate = controlledDate ?? internalDate;
  const setSelectedDate = onSelectedDateChange ?? setInternalDate;
  const [parsed, setParsed] = useState<ParsedGame[]>([]);
  const [ignoredLines, setIgnoredLines] = useState<IgnoredImportLine[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [scheduleMidnight, setScheduleMidnight] = useState(false);
  const [readingImage, setReadingImage] = useState(false);
  const [pendingImage, setPendingImage] = useState<{ file: File; preview: string } | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertGames = useInsertDailyGames();
  const republishDay = useRepublishScheduleDay();
  const createVersion = useCreateScheduleVersion();
  const [draftAvailable, setDraftAvailable] = useState(false);

  const [existingKeys, setExistingKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const raw = localStorage.getItem("admin_schedule_draft_v1");
      if (!raw) return;
      const draft = JSON.parse(raw) as { text?: string; selectedDate?: string; scheduleMidnight?: boolean };
      if (draft.text?.trim()) setDraftAvailable(true);
    } catch {
      localStorage.removeItem("admin_schedule_draft_v1");
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        if (!text.trim() && draftAvailable) return;
        if (!text.trim()) {
          localStorage.removeItem("admin_schedule_draft_v1");
          setDraftAvailable(false);
          return;
        }
        localStorage.setItem("admin_schedule_draft_v1", JSON.stringify({ text, selectedDate, scheduleMidnight, savedAt: new Date().toISOString() }));
      } catch { /* storage unavailable */ }
    }, 500);
    return () => window.clearTimeout(id);
  }, [text, selectedDate, scheduleMidnight, draftAvailable]);

  const restoreDraft = () => {
    try {
      const raw = localStorage.getItem("admin_schedule_draft_v1");
      if (!raw) return;
      const draft = JSON.parse(raw) as { text?: string; selectedDate?: string; scheduleMidnight?: boolean };
      setText(draft.text ?? "");
      if (draft.selectedDate) setSelectedDate(draft.selectedDate);
      setScheduleMidnight(Boolean(draft.scheduleMidnight));
      setParsed([]);
      setIgnoredLines([]);
      setDraftAvailable(false);
      toast.success("Rascunho restaurado");
    } catch {
      toast.error("Não foi possível restaurar o rascunho");
    }
  };

  const discardDraft = () => {
    localStorage.removeItem("admin_schedule_draft_v1");
    setDraftAvailable(false);
    toast.info("Rascunho descartado");
  };

  const handleProcess = async () => {
    if (!text.trim()) {
      toast.error("Cole o texto da programação primeiro");
      return;
    }
    const { games, ignoredLines: dropped } = parseScheduleTextDetailed(text, selectedDate);
    setIgnoredLines(dropped);
    if (games.length === 0) {
      toast.error(
        dropped.length
          ? `Nenhum jogo detectado — ${dropped.length} linha(s) não aproveitada(s), veja os motivos abaixo.`
          : "Nenhum jogo detectado. Verifique o formato do texto.",
      );
      return;
    }

    // Fetch existing games for all dates to mark duplicates
    const dates = [...new Set(games.map((g) => g.date))];
    const allKeys = new Set<string>();
    for (const d of dates) {
      const keys = await fetchExistingGameKeys(d);
      keys.forEach((k) => allKeys.add(k));
    }
    setExistingKeys(allKeys);

    // Auto-deselect duplicates AGAINST DB and INTERNAL duplicates inside the
    // pasted text itself (root cause of 28/04 publish error: same game listed
    // twice in the WhatsApp message).
    let dbDupCount = 0;
    let internalDupCount = 0;
    const seenInternal = new Set<string>();
    const markedGames = games.map((g) => {
      const key = gameKey(g);
      const isDbDup = allKeys.has(key);
      const isInternalDup = seenInternal.has(key);
      if (!isInternalDup) seenInternal.add(key);
      if (isDbDup) dbDupCount++;
      if (isInternalDup) internalDupCount++;
      const shouldDeselect = isDbDup || isInternalDup;
      return { ...g, selected: shouldDeselect ? false : g.selected };
    });

    setParsed(markedGames);
    const blockingCount = markedGames.filter((g) => g.selected && getBlockingErrors(g).length > 0).length;
    const unknownTagCount = markedGames.filter((g) => g.unknownSportTags?.length).length;
    if (blockingCount > 0) {
      toast.error(`${blockingCount} jogo(s) com erro bloqueante (horário/data) — corrija, desmarque ou remova para publicar`);
    }
    if (unknownTagCount > 0) {
      toast.warning(`${unknownTagCount} jogo(s) com tag de esporte desconhecida — confira o esporte na prévia`);
    }
    if (dropped.length > 0) {
      toast.warning(`${dropped.length} linha(s) do texto não viraram jogo — motivos na prévia`);
    }
    if (internalDupCount > 0) {
      toast.warning(
        `${internalDupCount} duplicata(s) interna(s) no texto — desmarcadas para evitar erro`
      );
    }
    if (dbDupCount > 0) {
      toast.warning(`${dbDupCount} jogo(s) já existente(s) — desmarcados automaticamente`);
    }
    if (internalDupCount === 0 && dbDupCount === 0 && blockingCount === 0 && unknownTagCount === 0 && dropped.length === 0) {
      toast.success(`${games.length} jogo(s) detectado(s)!`);
    }
    setTimeout(() => previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
  };

  const handleFillExample = () => {
    setText(PLACEHOLDER);
    toast.info("Texto de exemplo preenchido");
  };

  const compressImage = async (file: File, maxDim = 1600, quality = 0.82): Promise<string> => {
    // Always returns a JPEG data URL, downsized so the longest side ≤ maxDim
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    // Skip canvas re-encode for already-small images
    if (file.size < 800 * 1024) return dataUrl;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });

    const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.round(img.width * ratio);
    const h = Math.round(img.height * ratio);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", quality);
  };

  const handleReadImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Imagem muito grande (máx 10MB)");
      return;
    }

    setReadingImage(true);
    const toastId = toast.loading("Preparando imagem…");
    try {
      const base64 = await compressImage(file);
      toast.loading("Lendo com IA…", { id: toastId });

      const { data, error } = await supabase.functions.invoke("read-schedule-image", {
        body: { image: base64 },
      });

      // supabase-js wraps non-2xx as `error` but keeps the JSON body in `data`
      const friendly =
        (data && typeof data === "object" && "error" in data && (data as { error?: string }).error) ||
        (error && (error as { message?: string }).message) ||
        null;

      if (error || (data && typeof data === "object" && "error" in data)) {
        console.error("read-schedule-image failed:", { error, data });
        throw new Error(friendly || "Edge function retornou erro");
      }

      const extracted = (data?.text ?? "").trim();
      if (!extracted) {
        toast.error(data?.warning || "Não foi possível extrair texto da imagem", { id: toastId });
        return;
      }

      setText((prev) => (prev ? prev + "\n\n" + extracted : extracted));
      toast.success("Programação extraída da imagem!", { id: toastId });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao ler imagem";
      console.error("Image read error:", err);
      toast.error(msg, {
        id: toastId,
        action: {
          label: "Tentar novamente",
          onClick: () => handleReadImage(file),
        },
      });
    } finally {
      setReadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const [normalizing, setNormalizing] = useState(false);
  const handleNormalizeWithAI = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      toast.error("Cole um texto primeiro");
      return;
    }
    setNormalizing(true);
    const toastId = toast.loading("Normalizando com IA…");
    try {
      const { data, error } = await supabase.functions.invoke("read-schedule-image", {
        body: { text: trimmed },
      });
      const friendly =
        (data && typeof data === "object" && "error" in data && (data as { error?: string }).error) ||
        (error && (error as { message?: string }).message) ||
        null;
      if (error || (data && typeof data === "object" && "error" in data)) {
        throw new Error(friendly || "Edge function retornou erro");
      }
      const formatted = (data?.text ?? "").trim();
      if (!formatted) {
        toast.error(data?.warning || "A IA não retornou texto", { id: toastId });
        return;
      }
      setText(formatted);
      toast.success("Texto normalizado! Clique em Processar.", { id: toastId });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Erro ao normalizar";
      console.error("Normalize error:", err);
      toast.error(msg, {
        id: toastId,
        action: { label: "Tentar novamente", onClick: () => handleNormalizeWithAI() },
      });
    } finally {
      setNormalizing(false);
    }
  };

  // Live preview — debounced parse to show the detected games (with their
  // effective date/time) as the user types/pastes, BEFORE "Processar"
  const [livePreviewRows, setLivePreviewRows] = useState<PreviewRow[]>([]);
  const [liveIgnoredCount, setLiveIgnoredCount] = useState(0);
  useEffect(() => {
    if (!text.trim()) { setLivePreviewRows([]); setLiveIgnoredCount(0); return; }
    const t = setTimeout(() => {
      try {
        const detailed = parseScheduleTextDetailed(text, selectedDate);
        setLivePreviewRows(buildPreviewRows(detailed.games));
        setLiveIgnoredCount(detailed.ignoredLines.length);
      } catch { setLivePreviewRows([]); setLiveIgnoredCount(0); }
    }, 400);
    return () => clearTimeout(t);
  }, [text, selectedDate]);

  const isDateInPast = (dateStr: string): boolean => {
    const midnight = midnightInSaoPaulo(dateStr);
    return midnight.getTime() <= Date.now();
  };

  const getScheduleLabel = (): { text: string; isPast: boolean } => {
    // Usa as datas dos jogos selecionados (não só a "Data dos jogos"): o
    // texto pode trazer vários 📅, e o rótulo precisa dizer de quais dias.
    const dates = [...new Set(parsed.filter((g) => g.selected).map((g) => g.date))];
    const labelDates = dates.length > 0 ? dates : [selectedDate];
    const fmt = (ds: string) => {
      const [, m, d] = ds.split("-");
      const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
        .format(new Date(`${ds}T12:00:00-03:00`))
        .replace(".", "");
      return `${wd}, ${d}/${m}`;
    };
    const past = labelDates.every(isDateInPast);
    return {
      text: past
        ? "⚠️ Meia-noite já passou — será publicado imediatamente"
        : `Ativa em ${labelDates.map(fmt).join(" e ")} às 00:00 (Brasília)`,
      isPast: past,
    };
  };

  const buildInsertPayload = (selected: ParsedGame[]) => {
    return selected.map(({ selected: _, sport_type: parsedSport, sportSource: _src, parseErrors: _errs, unknownSportTags: _tags, ...g }) => {
      let publishAt: string | null = null;
      let active = true;

      if (scheduleMidnight) {
        const midnight = midnightInSaoPaulo(g.date);
        if (midnight.getTime() > Date.now()) {
          publishAt = midnight.toISOString();
          active = false;
        }
        // Se a meia-noite já passou, o jogo publica agora (active=true,
        // publish_at=null). O rótulo acima e o aviso em executePublish
        // deixam isso explícito — nunca em silêncio.
      }

      const finalSportType = parsedSport || detectSportType(g.competition, `${g.home_team} ${g.away_team}`);

      // Second barrier: sanitize all string fields before insert
      return {
        ...g,
        home_team: sanitizeStr(g.home_team),
        away_team: sanitizeStr(g.away_team),
        competition: sanitizeStr(g.competition),
        competition_detail: sanitizeStr(g.competition_detail),
        channels: normalizeChannelList(g.channels.map(sanitizeStr), channelMappings),
        active,
        archived: false,
        is_live: false,
        status_short: "NS",
        elapsed_minutes: null,
        publish_at: publishAt,
        sport_type: finalSportType,
      };
    });
  };

  const [midnightConfirmOpen, setMidnightConfirmOpen] = useState(false);
  const [pendingPublishAction, setPendingPublishAction] = useState<"publish" | "republish" | null>(null);

  const midnightGamesCount = parsed.filter((g) => g.selected && g.game_time === "00:00").length;
  /** Jogos selecionados com erro bloqueante: publicação travada até corrigir/desmarcar/remover. */
  const blockingSelectedCount = parsed.filter((g) => g.selected && getBlockingErrors(g).length > 0).length;

  const executePublish = async () => {
    const selected = parsed.filter((g) => g.selected);
    if (selected.length === 0) {
      toast.error("Selecione pelo menos um jogo");
      return;
    }
    if (blockingSelectedCount > 0) {
      toast.error(`${blockingSelectedCount} jogo(s) selecionado(s) com erro bloqueante (horário/data) — corrija, desmarque ou remova antes de publicar`);
      return;
    }

    // Warn if scheduling is ON but all dates are in the past
    if (scheduleMidnight) {
      const allPast = [...new Set(selected.map((g) => g.date))].every(isDateInPast);
      if (allPast) {
        toast.warning("Agendamento ativo, mas todas as datas são passadas — publicando imediatamente");
      }
    }

    try {
      const toInsert = buildInsertPayload(selected);
      const result = await insertGames.mutateAsync(toInsert);
      const { inserted, skipped } = result;

      if (inserted > 0 && user?.id) {
        const dates = toInsert.map((game) => String(game.date));
        try {
          await createVersion.mutateAsync({ action: "publish", dates, userId: user.id });
        } catch {
          toast.warning("A programação foi publicada, mas o histórico não pôde ser salvo.");
        }
      }

      if (inserted === 0 && skipped > 0) {
        toast.warning(`Todos os ${skipped} jogos já existem no banco`);
      } else if (skipped > 0) {
        toast.success(`${inserted} jogo(s) publicado(s), ${skipped} duplicata(s) ignorada(s)`);
      } else {
        const hasScheduled = toInsert.some((g) => g.publish_at);
        const msg = hasScheduled
          ? `${inserted} jogo(s) agendado(s) para meia-noite!`
          : `${inserted} jogo(s) publicado(s)!`;
        toast.success(msg, {
          action: {
            label: "Ver no público",
            onClick: () => window.open("/", "_blank"),
          },
        });
      }

      setParsed([]);
      setText("");
      localStorage.removeItem("admin_schedule_draft_v1");
    } catch (err: any) {
      const code = err?.code || err?.cause?.code;
      if (code === "23505") {
        toast.error("Jogos duplicados detectados (mesma data/horário/times). Nada foi publicado.");
      } else {
        toast.error(err.message || "Erro ao publicar");
      }
    }
  };

  const handlePublish = () => {
    if (insertGames.isPending) return; // anti double-click guard
    const selected = parsed.filter((g) => g.selected);
    if (selected.length === 0) {
      toast.error("Selecione pelo menos um jogo");
      return;
    }
    if (blockingSelectedCount > 0) {
      toast.error(`${blockingSelectedCount} jogo(s) selecionado(s) com erro bloqueante (horário/data) — corrija, desmarque ou remova antes de publicar`);
      return;
    }
    if (midnightGamesCount > 0) {
      setPendingPublishAction("publish");
      setMidnightConfirmOpen(true);
      return;
    }
    executePublish();
  };

  const executeRepublish = async () => {
    const selected = parsed.filter((g) => g.selected);
    if (selected.length === 0) return;
    if (blockingSelectedCount > 0) {
      toast.error(`${blockingSelectedCount} jogo(s) selecionado(s) com erro bloqueante (horário/data) — corrija, desmarque ou remova antes de republicar`);
      return;
    }
    try {
      // E3: uma chamada RPC atômica por data — snapshot do estado
      // anterior, delete do dia e insert numa transação só. Sem
      // fallback para o caminho antigo: se a RPC falhar, o dia fica
      // exatamente como estava.
      const summary = await republishDay.mutateAsync(buildInsertPayload(selected));
      const dupPart = summary.skippedDuplicates > 0
        ? `, ${summary.skippedDuplicates} duplicata(s) ignorada(s)`
        : "";
      toast.success(
        `Republicado! ${summary.inserted} jogo(s)${dupPart}; estado anterior (${summary.priorCount} jogo(s)) salvo no histórico.`,
      );
      setParsed([]);
      setText("");
      localStorage.removeItem("admin_schedule_draft_v1");
    } catch (err: any) {
      if (err instanceof RepublishError && err.completedDates.length > 0) {
        toast.error(
          `${err.completedDates.join(", ")} já republicado(s) (com snapshot no histórico). ` +
          `${err.failedDate} não foi alterado: o dia continua como estava. Motivo: ${err.message}`,
        );
      } else if (err?.code === "42501") {
        toast.error("Sem permissão para republicar. Nada foi alterado: o dia continua como estava.");
      } else {
        toast.error(`Nada foi alterado: o dia continua como estava. Motivo: ${err?.message || "erro ao republicar"}`);
      }
    }
  };

  const handleRepublish = () => {
    if (insertGames.isPending || republishDay.isPending) return; // anti double-click guard
    const selected = parsed.filter((g) => g.selected);
    if (selected.length === 0) return;
    if (blockingSelectedCount > 0) {
      toast.error(`${blockingSelectedCount} jogo(s) selecionado(s) com erro bloqueante (horário/data) — corrija, desmarque ou remova antes de republicar`);
      return;
    }
    if (midnightGamesCount > 0) {
      setPendingPublishAction("republish");
      setMidnightConfirmOpen(true);
      return;
    }
    executeRepublish();
  };

  const toggleGame = (idx: number) => {
    setParsed((prev) => prev.map((g, i) => (i === idx ? { ...g, selected: !g.selected } : g)));
  };

  const toggleAll = (selectAll: boolean) => {
    setParsed((prev) => prev.map((g) => ({ ...g, selected: selectAll })));
  };

  const updateGame = (idx: number, updates: Partial<ParsedGame>) => {
    setParsed((prev) =>
      prev.map((g, i) => {
        if (i !== idx) return g;
        const next: ParsedGame = { ...g, ...updates };
        // Corrigiu o horário/data no card → o erro bloqueante daquele campo sai.
        if (updates.game_time !== undefined && isValidGameTime(updates.game_time)) {
          next.parseErrors = (next.parseErrors ?? []).filter((e) => !/horário/i.test(e));
        }
        if (updates.date !== undefined && isValidDateString(updates.date)) {
          next.parseErrors = (next.parseErrors ?? []).filter((e) => !/data/i.test(e));
        }
        if (next.parseErrors && next.parseErrors.length === 0) delete next.parseErrors;
        // Escolheu o esporte na mão → o aviso de tag desconhecida sai.
        if (updates.sport_type !== undefined) delete next.unknownSportTags;
        return next;
      }),
    );
  };

  const removeGame = (idx: number) => {
    setParsed((prev) => prev.filter((_, i) => i !== idx));
    setEditingIdx(null);
  };

  /** Remove da lista as repetições internas do texto (mantém a 1ª) e os jogos já publicados. */
  const removeDuplicates = () => {
    const seen = new Set<string>();
    let removed = 0;
    setParsed((prev) =>
      prev.filter((g) => {
        const k = gameKey(g);
        if (existingKeys.has(k) || seen.has(k)) { removed++; return false; }
        seen.add(k);
        return true;
      }),
    );
    setTimeout(() => toast.success(removed > 0 ? `${removed} duplicado(s) removido(s) da lista` : "Nenhum duplicado para remover"), 0);
  };

  // Modo de visualização da prévia: revisão (editável) ou como aparece no site
  const [previewMode, setPreviewMode] = useState<"revisao" | "publico">("revisao");
  // Filtro do checklist: mostrar só jogos com determinado alerta (ou qualquer alerta)
  const [warningFilter, setWarningFilter] = useState<string | null>(null);
  useEffect(() => { setWarningFilter(null); }, [parsed.length]);

  const selectedCount = parsed.filter((g) => g.selected).length;

  // Group games by date for preview
  const gamesByDate = parsed.reduce<Record<string, { games: ParsedGame[]; indices: number[] }>>((acc, game, idx) => {
    if (!acc[game.date]) acc[game.date] = { games: [], indices: [] };
    acc[game.date].games.push(game);
    acc[game.date].indices.push(idx);
    return acc;
  }, {});

  const sortedDates = Object.keys(gamesByDate).sort();

  // Contexto de validação (canais conhecidos, duplicados)
  const warningCtx = useMemo<WarningCtx>(() => {
    const counts = new Map<string, number>();
    for (const g of parsed) {
      const k = gameKey(g);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const textDupKeys = new Set([...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k));
    return {
      knownChannel: (name: string) => isKnownChannel(name, channelMappings),
      hasLogo: (name: string) => channelHasLogo(name, channelMappings),
      resolveName: (name: string) => resolveChannel(name, channelMappings).name,
      existingKeys,
      textDupKeys,
    };
  }, [parsed, channelMappings, existingKeys]);

  const warningsByIdx = useMemo(() => parsed.map((g) => getGameWarnings(g, warningCtx)), [parsed, warningCtx]);
  // Só alertas reais (warn/error) dos jogos selecionados travam a publicação; "info" é apenas informativo.
  const selectedWarnings = useMemo(
    () => warningsByIdx.flatMap((ws, i) => (parsed[i]?.selected ? ws.filter((w) => w.level !== "info") : [])),
    [warningsByIdx, parsed],
  );
  const totalWarnings = selectedWarnings.length;
  const ackWarningsCount = selectedWarnings.filter((w) => w.level === "warn").length;
  const warningSummary = useMemo(() => {
    const m = new Map<string, { code: string; label: string; count: number; level: GameWarning["level"] }>();
    for (const w of selectedWarnings) {
      const short = w.label.split(":")[0].split(" — ")[0].replace(/^⏰ /, "");
      const cur = m.get(w.code);
      if (cur) cur.count++;
      else m.set(w.code, { code: w.code, label: short, count: 1, level: w.level });
    }
    return [...m.values()].sort((a, b) => (a.level === "error" ? -1 : b.level === "error" ? 1 : b.count - a.count));
  }, [selectedWarnings]);
  const hasDupWarnings = warningSummary.some((w) => w.code.startsWith("dup"));
  const gameMatchesFilter = (idx: number) => {
    if (!warningFilter) return true;
    const ws = warningsByIdx[idx] ?? [];
    return warningFilter === "any" ? ws.some((w) => w.level !== "info") : ws.some((w) => w.code === warningFilter);
  };
  /** Converte um jogo processado no formato usado pelos cards públicos. */
  const toDailyGame = (g: ParsedGame, idx: number): DailyGame => ({
    id: `preview-${idx}`,
    date: g.date,
    home_team: g.home_team,
    away_team: g.away_team,
    competition: g.competition,
    competition_detail: g.competition_detail || null,
    game_time: g.game_time || "00:00",
    channels: normalizeChannelList(g.channels, channelMappings),
    is_live: false,
    is_womens: g.is_womens,
    active: true,
    archived: false,
    status_short: "NS",
    elapsed_minutes: null,
    publish_at: null,
    sport_type: g.sport_type || detectSportType(g.competition, `${g.home_team} ${g.away_team}`),
    created_at: new Date().toISOString(),
  });
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => setReviewed(false), [parsed]);

  const reviewSummary = useMemo(() => {
    const sel = parsed.filter((g) => g.selected);
    const sports = new Map<string, number>();
    const channels = new Map<string, number>();
    const dates = new Set<string>();
    for (const g of sel) {
      const sp = g.sport_type || detectSportType(g.competition, `${g.home_team} ${g.away_team}`);
      sports.set(sp, (sports.get(sp) ?? 0) + 1);
      for (const c of g.channels) channels.set(c, (channels.get(c) ?? 0) + 1);
      dates.add(g.date);
    }
    return {
      count: sel.length,
      newCount: sel.filter((g) => !existingKeys.has(gameKey(g))).length,
      existingCount: sel.filter((g) => existingKeys.has(gameKey(g))).length,
      sports: [...sports.entries()].sort((a, b) => b[1] - a[1]),
      channels: [...channels.entries()].sort((a, b) => b[1] - a[1]),
      dates: [...dates].sort(),
      dateMismatch: [...dates].some((d) => d !== selectedDate),
    };
  }, [parsed, selectedDate, existingKeys]);

  const republishRemovalCount = useMemo(
    () => parsed.filter((g) => existingKeys.has(gameKey(g))).length,
    [parsed, existingKeys],
  );

  /** Linhas do texto que não viraram jogo (ou com problema), com motivo. */
  const ignoredLinesPanel = ignoredLines.length > 0 && (
    <details className="rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3" aria-label="Linhas não aproveitadas">
      <summary className="cursor-pointer text-[11px] font-bold text-amber-300">
        ⚠️ {ignoredLines.length} linha{ignoredLines.length !== 1 ? "s" : ""} do texto não virou jogo ou trouxe problema — ver motivos
      </summary>
      <ul className="mt-2 space-y-1.5">
        {ignoredLines.map((item, i) => (
          <li key={i} className="text-[11px] leading-snug">
            <span className="font-mono text-foreground/90 break-words">{item.line}</span>
            <span className="text-muted-foreground"> — {item.reason}</span>
          </li>
        ))}
      </ul>
    </details>
  );

  return (
    <div className="space-y-5">
      {/* STEP 1 — Configuration */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-2 mb-4">
            <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-primary/20 text-primary text-[11px] font-bold">1</span>
            <h3 className="text-sm font-bold text-foreground">Configuração</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] text-muted-foreground font-medium">Data dos jogos</label>
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs h-11 glass-panel border-white/[0.1]"
              />
              <p className="text-[9px] text-muted-foreground">📅 Data destino: jogos sem 📅 no texto vão para <strong className="text-foreground">{formatDatePt(selectedDate)}</strong> — é a mesma data da lista de Jogos Publicados abaixo; mudar aqui muda lá também</p>
            </div>

            <div className={`flex items-center gap-3 p-3 rounded-xl glass-panel border ${
              scheduleMidnight && getScheduleLabel().isPast
                ? "border-destructive/30 bg-destructive/[0.05]"
                : "border-amber-500/20 bg-amber-500/[0.03]"
            }`}>
              <Clock className="h-4 w-4 text-amber-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-foreground">Agendar publicação</p>
                {scheduleMidnight ? (
                  <p className={`text-[9px] leading-tight font-medium ${
                    getScheduleLabel().isPast ? "text-destructive" : "text-emerald-400"
                  }`}>
                    {getScheduleLabel().text}
                  </p>
                ) : (
                  <p className="text-[9px] text-muted-foreground leading-tight">Publica agora, imediatamente (sem agendamento)</p>
                )}
              </div>
              <span className="flex min-h-11 min-w-11 items-center justify-center"><Switch checked={scheduleMidnight} onCheckedChange={setScheduleMidnight} aria-label="Agendar para meia-noite" /></span>
            </div>

            <div className="sm:col-span-2 flex items-center gap-3 p-3 rounded-xl glass-panel border border-white/[0.08]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-foreground">
                  Madrugada vale o fim do dia
                </p>
                <p className="text-[9px] text-muted-foreground leading-tight">
                  Só o jogo das 00:00 acontece no fim do dia da programação (ex.: 00:00 de 07/11 vale 08/11 às 00:00, Brasília) e aparece por último na lista do dia. Jogos das 00:10 em diante ficam no dia da programação. A data gravada não muda.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* STEP 2 — Text input */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-primary/20 text-primary text-[11px] font-bold">2</span>
            <h3 className="text-sm font-bold text-foreground">Texto da Programação</h3>
          </div>

          {draftAvailable && !text.trim() && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/[0.05] p-3" role="status">
              <div>
                <p className="text-xs font-semibold text-foreground">Rascunho recuperável</p>
                <p className="text-[10px] text-muted-foreground">Há uma programação não publicada salva neste navegador.</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={restoreDraft} className="min-h-11">Restaurar</Button>
                <Button type="button" size="sm" variant="ghost" onClick={discardDraft} className="min-h-11">Descartar</Button>
              </div>
            </div>
          )}

          {pendingImage && (
            <div className="flex items-center gap-3 p-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06]">
              <img
                src={pendingImage.preview}
                alt="Imagem colada"
                className="h-12 w-12 rounded object-cover border border-white/10 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold text-foreground">📷 Imagem pronta para extrair</p>
                <p className="text-[9px] text-muted-foreground leading-tight">
                  Nada foi enviado ainda. Clique em "Extrair com IA" para processar (consome créditos).
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  const f = pendingImage.file;
                  setPendingImage(null);
                  handleReadImage(f);
                }}
                disabled={readingImage}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] min-h-11 shrink-0"
              >
                {readingImage ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Wand2 className="h-3 w-3 mr-1" />}
                Extrair com IA
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPendingImage(null)}
                className="min-h-11 min-w-11 p-0 text-muted-foreground shrink-0"
                aria-label="Descartar imagem"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          <Textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setParsed([]); setIgnoredLines([]); }}
            onPaste={(e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.startsWith("image/")) {
                  e.preventDefault();
                  const file = items[i].getAsFile();
                  if (file) {
                    // Não chama IA automaticamente — só prepara para confirmação explícita.
                    const preview = URL.createObjectURL(file);
                    setPendingImage((prev) => {
                      if (prev?.preview) URL.revokeObjectURL(prev.preview);
                      return { file, preview };
                    });
                    toast.info("Imagem colada — clique em 'Extrair com IA' para processar");
                  }
                  return;
                }
              }
            }}
            placeholder={PLACEHOLDER}
            className="min-h-[200px] bg-secondary/30 border-border/30 text-sm font-mono"
            disabled={readingImage}
          />
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] text-muted-foreground/60">💡 Cole texto do WhatsApp, ou cole/selecione uma imagem (a IA só roda se você clicar)</p>
            {livePreviewRows.length > 0 && (
              <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 text-[10px] shrink-0">
                {livePreviewRows.length} jogo{livePreviewRows.length !== 1 ? "s" : ""} detectado{livePreviewRows.length !== 1 ? "s" : ""}
              </Badge>
            )}
          </div>

          {/* Prévia antes de Processar: jogos detectados com data/hora efetiva.
              A madrugada vale o fim do dia (00:00 de 07/11 vale 08/11 00:00) e
              aparece por último, na sequência em que vai ao ar. */}
          {livePreviewRows.length > 0 && parsed.length === 0 && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-foreground">
                  Prévia — {livePreviewRows.length} jogo{livePreviewRows.length !== 1 ? "s" : ""} detectado{livePreviewRows.length !== 1 ? "s" : ""} (antes de Processar)
                </p>
                <p className="text-[9px] text-muted-foreground">ordenado pelo horário efetivo</p>
              </div>
              {liveIgnoredCount > 0 && (
                <p className="text-[10px] font-semibold text-amber-400">
                  ⚠️ {liveIgnoredCount} linha{liveIgnoredCount !== 1 ? "s" : ""} não aproveitada{liveIgnoredCount !== 1 ? "s" : ""} — motivos após Processar
                </p>
              )}
              <div className="max-h-56 overflow-y-auto scrollbar-none space-y-1">
                {livePreviewRows.map((row) => (
                  <div key={row.key} className="flex items-baseline justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                    <p className="text-[11px] font-semibold text-foreground truncate">
                      {row.teams}
                    </p>
                    <p className="text-[10px] text-muted-foreground tabular-nums shrink-0">
                      {formatDatePt(row.date)} {row.gameTime}
                      {row.isDawn && (
                        <span className="text-amber-300 font-semibold"> → vale {row.effectiveLabel} 🌙</span>
                      )}
                      {row.error && (
                        <span className="text-red-400 font-semibold"> ⛔ {row.error}</span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              onClick={handleProcess}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 min-h-[44px]"
            >
              <FileText className="h-4 w-4 mr-2" />
              Processar
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setText("");
                setParsed([]);
                setIgnoredLines([]);
                setEditingIdx(null);
                toast.info("Campos limpos");
              }}
              className="text-muted-foreground min-h-[44px]"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Limpar
            </Button>
            <Button
              variant="outline"
              onClick={handleFillExample}
              className="text-muted-foreground min-h-[44px]"
            >
              <Clipboard className="h-4 w-4 mr-2" />
              Exemplo
            </Button>
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              disabled={readingImage}
              className="text-muted-foreground min-h-[44px]"
              title="Seleciona uma imagem e usa IA para extrair o texto (consome créditos)"
            >
              {readingImage ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Camera className="h-4 w-4 mr-2" />
              )}
              {readingImage ? "Lendo..." : "Ler Imagem"}
              <Badge variant="outline" className="ml-2 h-4 px-1 border-amber-500/30 text-amber-400 text-[8px] font-bold">IA</Badge>
            </Button>
            <Button
              variant="outline"
              onClick={handleNormalizeWithAI}
              disabled={normalizing || !text.trim()}
              className="text-muted-foreground min-h-[44px]"
              title="Reformata qualquer texto livre no padrão canônico usando IA (consome créditos)"
            >
              {normalizing ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4 mr-2" />
              )}
              {normalizing ? "Normalizando..." : "Normalizar"}
              <Badge variant="outline" className="ml-2 h-4 px-1 border-amber-500/30 text-amber-400 text-[8px] font-bold">IA</Badge>
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleReadImage(file);
              }}
            />
          </div>
        </div>
      </div>

      {parsed.length === 0 && ignoredLinesPanel}

      {/* STEP 3 — Preview (only after processing) */}
      {parsed.length > 0 && (
        <div ref={previewRef} className="glass-panel rounded-2xl overflow-hidden">
          {/* Summary bar */}
          <div className="p-4 border-b border-white/[0.06] bg-secondary/20">
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-primary/20 text-primary text-[11px] font-bold">3</span>
              <h3 className="text-sm font-bold text-foreground">Preview</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <Badge variant="outline" className="border-white/[0.1] text-foreground font-semibold">
                {parsed.length} jogos
              </Badge>
              <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 font-semibold">
                {selectedCount} selecionados
              </Badge>
              {blockingSelectedCount > 0 ? (
                <Badge className="bg-red-500/15 text-red-400 border-red-500/25">
                  <AlertTriangle className="h-2.5 w-2.5 mr-1" />
                  {blockingSelectedCount} erro{blockingSelectedCount !== 1 ? "s" : ""} bloqueante{blockingSelectedCount !== 1 ? "s" : ""}
                </Badge>
              ) : totalWarnings > 0 && (
                <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20">
                  <AlertTriangle className="h-2.5 w-2.5 mr-1" />
                  {totalWarnings} alerta{totalWarnings !== 1 ? "s" : ""}
                </Badge>
              )}
              {ignoredLines.length > 0 && (
                <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20">
                  {ignoredLines.length} linha{ignoredLines.length !== 1 ? "s" : ""} não aproveitada{ignoredLines.length !== 1 ? "s" : ""}
                </Badge>
              )}
              {scheduleMidnight && (
                <Badge className="bg-amber-500/15 text-amber-400 border-amber-500/20">
                  <Clock className="h-2.5 w-2.5 mr-1" />
                  Agendado 00:00 ({sortedDates.map(d => {
                    const [, m, day] = d.split("-");
                    return `${day}/${m}`;
                  }).join(", ")})
                </Badge>
              )}
              <div className="ml-auto flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => toggleAll(true)}
                  className="min-h-11 text-[11px] text-muted-foreground px-3"
                >
                  <CheckSquare className="h-3 w-3 mr-1" />
                  Todos
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => toggleAll(false)}
                  className="min-h-11 text-[11px] text-muted-foreground px-3"
                >
                  <Square className="h-3 w-3 mr-1" />
                  Nenhum
                </Button>
              </div>
            </div>
          </div>

          {/* Checklist de revisão */}
          <div className="px-4 sm:px-5 pt-4 space-y-3">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3" aria-label="Checklist de revisão">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <ListChecks className="h-4 w-4 text-primary" aria-hidden />
                <p className="text-xs font-bold text-foreground">Checklist de revisão</p>
                {totalWarnings === 0 ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Sem pendências — pode publicar direto
                  </span>
                ) : blockingSelectedCount > 0 ? (
                  <span className="text-[11px] text-red-400 font-semibold">
                    {blockingSelectedCount} erro{blockingSelectedCount !== 1 ? "s" : ""} bloqueante{blockingSelectedCount !== 1 ? "s" : ""} — publicação travada
                  </span>
                ) : (
                  <span className="text-[11px] text-amber-400 font-semibold">
                    {totalWarnings} alerta{totalWarnings !== 1 ? "s" : ""} em jogos selecionados — revise antes de publicar
                  </span>
                )}
                <div className="ml-auto inline-flex rounded-lg border border-white/[0.1] overflow-hidden" role="tablist" aria-label="Modo da prévia">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewMode === "revisao"}
                    onClick={() => setPreviewMode("revisao")}
                    className={`px-3 min-h-11 text-[11px] font-semibold inline-flex items-center gap-1 ${previewMode === "revisao" ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-white/[0.04]"}`}
                  >
                    <Pencil className="h-3 w-3" /> Revisar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewMode === "publico"}
                    onClick={() => setPreviewMode("publico")}
                    className={`px-3 min-h-11 text-[11px] font-semibold inline-flex items-center gap-1 ${previewMode === "publico" ? "bg-primary/20 text-primary" : "text-muted-foreground hover:bg-white/[0.04]"}`}
                  >
                    <Eye className="h-3 w-3" /> Como no site
                  </button>
                </div>
              </div>
              {parsed.length > 0 && [...new Set(parsed.map((g) => g.date))].some((d) => d !== selectedDate) && (
                <p className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-[11px] font-semibold text-amber-300">
                  Atenção: o texto trouxe jogos de {[...new Set(parsed.map((g) => g.date))].map(formatDatePt).join(", ")} — diferente da data selecionada ({formatDatePt(selectedDate)}). Eles vão para essas datas, não para a selecionada.
                </p>
              )}
              {ignoredLinesPanel}
              {blockingSelectedCount > 0 && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/[0.07] px-3 py-2 text-[11px] font-bold text-red-300" role="alert">
                  ⛔ {blockingSelectedCount} jogo{blockingSelectedCount !== 1 ? "s" : ""} selecionado{blockingSelectedCount !== 1 ? "s" : ""} com erro bloqueante (horário/data) — publicação travada até corrigir, desmarcar ou remover. O checkbox de revisão não libera erro.
                </p>
              )}
              {totalWarnings > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWarningFilter(warningFilter === "any" ? null : "any")}
                    aria-pressed={warningFilter === "any"}
                    className={`text-[11px] px-3 min-h-11 rounded-md border font-semibold ${warningFilter === "any" ? "border-amber-400/60 bg-amber-500/15 text-amber-300" : "border-white/[0.1] text-foreground hover:bg-white/[0.04]"}`}
                  >
                    Só com alertas
                  </button>
                  {warningSummary.map((w) => (
                    <button
                      key={w.code}
                      type="button"
                      onClick={() => setWarningFilter(warningFilter === w.code ? null : w.code)}
                      aria-pressed={warningFilter === w.code}
                      className={`text-[11px] px-3 min-h-11 rounded-md border inline-flex items-center gap-1 ${
                        warningFilter === w.code
                          ? "border-amber-400/60 bg-amber-500/15 text-amber-300"
                          : w.level === "error" ? "border-red-500/30 text-red-300 hover:bg-red-500/10" : "border-white/[0.1] text-foreground hover:bg-white/[0.04]"
                      }`}
                    >
                      {w.code.startsWith("dup") ? <Copy className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {w.label} <span className="text-muted-foreground">×{w.count}</span>
                    </button>
                  ))}
                  {hasDupWarnings && (
                    <Button size="sm" variant="outline" onClick={removeDuplicates} className="min-h-11 text-[11px] border-amber-500/30 text-amber-300 hover:bg-amber-500/10 ml-auto">
                      <Trash2 className="h-3 w-3 mr-1" /> Remover duplicados
                    </Button>
                  )}
                  {warningFilter && (
                    <button type="button" onClick={() => setWarningFilter(null)} className="text-[11px] text-muted-foreground underline underline-offset-2 min-h-11 px-2">
                      Limpar filtro
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Prévia pública: como os cards aparecem no site */}
          {previewMode === "publico" && (
            <div className="p-4 sm:p-5 space-y-5">
              <p className="text-[11px] text-muted-foreground">Prévia dos jogos selecionados, com canais já normalizados, na mesma aparência da aba Programação do site.</p>
              {blockingSelectedCount > 0 && (
                <p className="text-[11px] font-semibold text-red-400">⛔ {blockingSelectedCount} jogo{blockingSelectedCount !== 1 ? "s" : ""} com erro bloqueante fora desta prévia — corrija na aba Revisar (nada de horário inventado aqui).</p>
              )}
              {sortedDates.map((date) => {
                const group = gamesByDate[date];
                const rows = group.games
                  .map((g, li) => ({ g, idx: group.indices[li] }))
                  .filter(({ g, idx }) => g.selected && gameMatchesFilter(idx) && getBlockingErrors(g).length === 0)
                  // Ordena pelo horário efetivo (dia esportivo), não pela string
                  // do horário — só o jogo das 00:00 vai por último.
                  .sort((a, b) => getGameTimestamp(a.g.date, a.g.game_time).getTime() - getGameTimestamp(b.g.date, b.g.game_time).getTime());
                if (rows.length === 0) return null;
                return (
                  <div key={date}>
                    <p className="text-xs font-bold text-foreground mb-3">📅 {formatDatePt(date)} — {rows.length} jogo{rows.length !== 1 ? "s" : ""}</p>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {rows.map(({ g, idx }, i) => (
                        <GamePremiumCard key={idx} game={toDailyGame(g, idx)} index={i} showSport />
                      ))}
                    </div>
                  </div>
                );
              })}
              {selectedCount === 0 && <p className="text-xs text-muted-foreground">Nenhum jogo selecionado para pré-visualizar.</p>}
            </div>
          )}

          {/* Games grouped by date */}
          <div className={`p-4 sm:p-5 space-y-5 ${previewMode === "publico" ? "hidden" : ""}`}>
            {sortedDates.map((date) => {
              const group = gamesByDate[date];
              const dateSelectedCount = group.games.filter((g) => g.selected).length;
              return (
                <div key={date}>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-xs font-bold text-foreground">
                      📅 {formatDatePt(date)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      — {group.games.length} jogo{group.games.length !== 1 ? "s" : ""}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-semibold">
                      ({dateSelectedCount} selecionados)
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {group.games.map((game, localIdx) => {
                      const globalIdx = group.indices[localIdx];
                      if (!gameMatchesFilter(globalIdx)) return null;
                      const warnings = warningsByIdx[globalIdx] ?? [];
                      const hasError = warnings.some((w) => w.level === "error");
                      const hasBlocking = warnings.some((w) => w.level !== "info");
                      const resolvedSport = game.sport_type || detectSportType(game.competition, `${game.home_team} ${game.away_team}`);
                      const sportEmoji = SPORT_EMOJI[resolvedSport] || '⚽';
                      const hasVsWarning = warnings.some((w) => w.code === "vs");
                      return (
                        <div
                          key={globalIdx}
                          className={`rounded-xl glass-panel p-3 space-y-2 transition-all duration-200 ${
                            !game.selected ? "opacity-40" : ""
                          } ${hasError ? "ring-1 ring-red-500/50" : hasBlocking ? "ring-1 ring-amber-500/30" : ""}`}
                        >
                          {editingIdx === globalIdx ? (
                            <EditGameForm
                              game={game}
                              onSave={(updates) => { updateGame(globalIdx, updates); setEditingIdx(null); }}
                              onCancel={() => setEditingIdx(null)}
                            />
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-bold text-foreground truncate">
                                  {game.away_team
                                    ? `${game.home_team} x ${game.away_team}`
                                    : game.home_team}
                                </p>
                                {/* Correções rápidas: horário e competição direto no card */}
                                <div className="flex items-center gap-1.5 mt-1">
                                  <label className="sr-only" htmlFor={`qt-${globalIdx}`}>Horário</label>
                                  <input
                                    id={`qt-${globalIdx}`}
                                    type="time"
                                    value={game.game_time}
                                    onChange={(e) => updateGame(globalIdx, { game_time: e.target.value })}
                                    className={`min-h-11 w-[96px] text-[11px] font-semibold tabular-nums rounded-md border bg-secondary/50 px-1.5 text-foreground ${!game.game_time ? "border-red-500/50" : "border-white/[0.1]"}`}
                                  />
                                  <label className="sr-only" htmlFor={`qc-${globalIdx}`}>Competição</label>
                                  <input
                                    id={`qc-${globalIdx}`}
                                    type="text"
                                    value={game.competition}
                                    placeholder="Competição"
                                    onChange={(e) => updateGame(globalIdx, { competition: e.target.value })}
                                    className={`min-h-11 flex-1 min-w-0 text-[11px] rounded-md border bg-secondary/50 px-1.5 text-foreground placeholder:text-muted-foreground/60 ${!game.competition ? "border-amber-500/50" : "border-white/[0.1]"}`}
                                  />
                                </div>
                                {game.competition_detail && (
                                  <p className="text-[10px] text-muted-foreground/70 mt-0.5 truncate">· {game.competition_detail}</p>
                                )}
                                {game.game_time && isDawnGame(game.game_time) && (
                                  <p className="text-[10px] text-amber-300 font-semibold mt-0.5">
                                    🌙 Vale {formatEffectiveGameDateTime(game.date, game.game_time)} (fim do dia {formatDatePt(game.date)})
                                  </p>
                                )}
                                {hasVsWarning && (
                                  <button
                                    type="button"
                                    onClick={() => updateGame(globalIdx, { home_team: `${game.home_team} — ${game.away_team}`, away_team: "" })}
                                    className="mt-1 inline-flex min-h-11 items-center text-[11px] font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
                                  >
                                    Juntar como evento único (sem "x")
                                  </button>
                                )}
                                <p className="text-[11px] text-muted-foreground/60">
                                  📺 {game.channels.join(", ") || "—"}
                                </p>
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  <select
                                    value={resolvedSport}
                                    onChange={(e) => updateGame(globalIdx, { sport_type: e.target.value as SportType })}
                                    className="min-h-11 text-[11px] px-2 rounded-md border border-white/[0.1] bg-secondary/50 text-foreground cursor-pointer appearance-none pr-5"
                                    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")", backgroundRepeat: "no-repeat", backgroundPosition: "right 4px center" }}
                                    title="Clique para corrigir o esporte"
                                  >
                                    {(Object.keys(SPORT_EMOJI) as SportType[]).map((st) => (
                                      <option key={st} value={st}>
                                        {SPORT_EMOJI[st]} {SPORT_LABEL[st]}
                                      </option>
                                    ))}
                                  </select>
                                  {game.sportSource && (
                                    <span
                                      title={
                                        game.sportSource === "tag"
                                          ? "Esporte definido pela tag #esporte"
                                          : game.sportSource === "emoji"
                                            ? "Esporte deduzido do emoji"
                                            : game.sportSource === "seção"
                                              ? "Esporte herdado do cabeçalho da seção"
                                              : game.sportSource === "texto"
                                                ? "Esporte adivinhado pelo texto — confira"
                                                : "Padrão (futebol) — confira"
                                      }
                                      className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${
                                        game.sportSource === "tag"
                                          ? "bg-emerald-500/15 text-emerald-400"
                                          : game.sportSource === "emoji"
                                            ? "bg-sky-500/15 text-sky-400"
                                            : "bg-amber-500/10 text-amber-400"
                                      }`}
                                    >
                                      {game.sportSource}
                                    </span>
                                  )}
                                  {game.is_womens && (

                                    <span className="text-[10px] bg-pink-500/20 text-pink-400 px-1.5 py-0.5 rounded font-semibold">
                                      Feminino
                                    </span>
                                  )}
                                  {warnings.map((w) => (
                                    <span
                                      key={w.code}
                                      className={`inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded ${
                                        w.level === "error"
                                          ? "text-red-400 bg-red-500/10"
                                          : w.level === "info"
                                            ? "text-sky-300 bg-sky-500/10"
                                            : "text-amber-400 bg-amber-500/10"
                                      }`}
                                    >
                                      {w.code.startsWith("dup") ? <Copy className="h-2.5 w-2.5" /> : w.level === "info" ? <Wand2 className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
                                      {w.label}
                                    </span>
                                  ))}
                                  {warnings
                                    .filter((w) => w.code === "unknown-channel")
                                    .flatMap((w) => w.channels ?? [])
                                    .map((ch) => (
                                      <UnknownChannelActions key={ch} channelName={ch} />
                                    ))}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditingIdx(globalIdx)}
                                  aria-label="Editar jogo"
                                  title="Editar jogo"
                                  className="flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-white/[0.06] text-muted-foreground"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeGame(globalIdx)}
                                  aria-label="Remover da lista"
                                  title="Remover da lista"
                                  className="flex min-h-11 min-w-11 items-center justify-center rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                                <span className="flex min-h-11 min-w-11 items-center justify-center">
                                  <Switch
                                    checked={game.selected}
                                    onCheckedChange={() => toggleGame(globalIdx)}
                                    aria-label="Incluir na publicação"
                                  />
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sticky action bar */}
          <div className="p-4 border-t border-white/[0.06] bg-background/80 backdrop-blur-sm sticky bottom-0">
            <div className="flex flex-wrap gap-2">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    disabled={insertGames.isPending || selectedCount === 0}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-8 min-h-11"
                  >
                    {insertGames.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Check className="h-4 w-4 mr-2" />
                    )}
                    {scheduleMidnight && !getScheduleLabel().isPast
                      ? `Agendar ${selectedCount}`
                      : `Publicar ${selectedCount}`}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="glass-panel border-white/[0.08] max-h-[85vh] overflow-y-auto sm:max-w-lg">
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      {scheduleMidnight && !getScheduleLabel().isPast ? "Revisar e agendar" : "Revisar e publicar"}
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                      <div className="space-y-3 text-left">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                          <div className="rounded-lg bg-white/[0.04] p-2">
                            <p className="text-lg font-bold text-foreground tabular-nums">{reviewSummary.count}</p>
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">jogos</p>
                          </div>
                          <div className="rounded-lg bg-white/[0.04] p-2">
                            <p className="text-lg font-bold text-emerald-400 tabular-nums">{reviewSummary.newCount}</p>
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">novos</p>
                          </div>
                          <div className="rounded-lg bg-white/[0.04] p-2">
                            <p className="text-lg font-bold text-amber-400 tabular-nums">{reviewSummary.existingCount}</p>
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">já existentes</p>
                          </div>
                          <div className="rounded-lg bg-white/[0.04] p-2">
                            <p className="text-lg font-bold text-foreground tabular-nums">{totalWarnings}</p>
                            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">alertas</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {reviewSummary.sports.map(([sp, n]) => (
                            <span key={sp} className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-foreground">
                              {SPORT_EMOJI[sp as SportType]} {SPORT_LABEL[sp as SportType] ?? sp} · {n}
                            </span>
                          ))}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          📅 {reviewSummary.dates.map(formatDatePt).join(", ")}
                          {reviewSummary.dateMismatch && (
                            <span className="text-amber-400 font-semibold"> · diferente da data selecionada ({formatDatePt(selectedDate)})</span>
                          )}
                        </p>
                        {republishRemovalCount > 0 && (
                          <p className="text-[11px] text-amber-400">Na republicação, os jogos atuais dessas datas serão substituídos pela seleção revisada.</p>
                        )}
                        {blockingSelectedCount > 0 && (
                          <div className="rounded-lg border border-red-500/30 bg-red-500/[0.07] p-3 space-y-1" role="alert">
                            <p className="text-[11px] font-bold text-red-400 flex items-center gap-1">
                              <AlertTriangle className="h-3.5 w-3.5" /> {blockingSelectedCount} jogo{blockingSelectedCount !== 1 ? "s" : ""} com erro bloqueante — não publica
                            </p>
                            <ul className="text-[11px] text-foreground/85 space-y-0.5">
                              {warningSummary.filter((w) => w.level === "error").map((w) => (
                                <li key={w.code}>• {w.label} <span className="text-muted-foreground">×{w.count}</span></li>
                              ))}
                            </ul>
                            <p className="text-[11px] text-foreground/85">Volte e corrija o horário/data, desmarque ou remova esses jogos. O checkbox de revisão não libera erro bloqueante.</p>
                          </div>
                        )}
                        {ackWarningsCount > 0 ? (
                          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3 space-y-2">
                            <p className="text-[11px] font-bold text-amber-400 flex items-center gap-1">
                              <AlertTriangle className="h-3.5 w-3.5" /> {ackWarningsCount} alerta{ackWarningsCount !== 1 ? "s" : ""} nos jogos selecionados
                            </p>
                            <ul className="text-[11px] text-foreground/85 space-y-0.5">
                              {warningSummary.filter((w) => w.level !== "error").map((w) => (
                                <li key={w.code}>• {w.label} <span className="text-muted-foreground">×{w.count}</span></li>
                              ))}
                            </ul>
                            <label className="flex items-start gap-2 text-[11px] text-foreground cursor-pointer min-h-11">
                              <span className="flex min-h-11 min-w-11 shrink-0 items-start justify-center pt-1"><Checkbox checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} /></span>
                              <span>Revisei os alertas e quero {scheduleMidnight && !getScheduleLabel().isPast ? "agendar" : "publicar"} mesmo assim. Você pode fechar e editar os jogos antes.</span>
                            </label>
                          </div>
                        ) : blockingSelectedCount === 0 && (
                          <p className="text-[11px] text-emerald-400 font-semibold">✓ Nenhum alerta. Pronto para {scheduleMidnight && !getScheduleLabel().isPast ? "agendar" : "publicar"}.</p>
                        )}
                      </div>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="min-h-11">Voltar e editar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handlePublish}
                      disabled={blockingSelectedCount > 0 || (ackWarningsCount > 0 && !reviewed)}
                      className="bg-emerald-600 hover:bg-emerald-700 min-h-11"
                    >
                      {scheduleMidnight && !getScheduleLabel().isPast ? "Agendar" : "Publicar"} {selectedCount}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <Button
                variant="outline"
                disabled={selectedCount === 0}
                onClick={() => {
                  const summary = generateWhatsAppSummary(parsed);
                  navigator.clipboard.writeText(summary).then(() => {
                    toast.success("Resumo copiado!");
                  }).catch(() => {
                    toast.error("Erro ao copiar");
                  });
                }}
                className="border-primary/30 text-primary hover:bg-primary/10 min-h-11"
              >
                <Clipboard className="h-4 w-4 mr-2" />
                Copiar resumo
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    disabled={republishDay.isPending || selectedCount === 0}
                    className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10 min-h-11"
                  >
                    Limpar e Republicar
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="glass-panel border-white/[0.08]">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Confirmar republicação</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                      <div className="space-y-3 text-left">
                        <p>
                          Isso vai <strong>substituir todos os jogos já publicados</strong> das datas{" "}
                          {[...new Set(parsed.filter((g) => g.selected).map((g) => g.date))].join(", ")} — inclusive os que
                          você postou antes e não estão neste texto, arquivados e placares — pelos {selectedCount} jogo(s)
                          selecionado(s). O estado anterior de cada data fica salvo no histórico de publicações e pode ser
                          restaurado. Se quer apenas acrescentar jogos, use <strong>Publicar</strong> (duplicatas são ignoradas).
                        </p>
                        {blockingSelectedCount > 0 && (
                          <p className="rounded-lg border border-red-500/30 bg-red-500/[0.07] px-3 py-2 text-[11px] font-bold text-red-300" role="alert">
                            ⛔ {blockingSelectedCount} jogo{blockingSelectedCount !== 1 ? "s" : ""} selecionado{blockingSelectedCount !== 1 ? "s" : ""} com erro bloqueante (horário/data) — republicação travada até corrigir, desmarcar ou remover.
                          </p>
                        )}
                        {ackWarningsCount > 0 && (
                          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3 space-y-2">
                            <p className="text-[11px] font-bold text-amber-400">
                              {ackWarningsCount} alerta{ackWarningsCount !== 1 ? "s" : ""} nos jogos selecionados: {warningSummary.filter((w) => w.level !== "error").map((w) => `${w.label} ×${w.count}`).join(" · ")}
                            </p>
                            <label className="flex items-start gap-2 text-[11px] text-foreground cursor-pointer min-h-11">
                              <span className="flex min-h-11 min-w-11 shrink-0 items-start justify-center pt-1"><Checkbox checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} /></span>
                              <span>Revisei os alertas e quero republicar mesmo assim.</span>
                            </label>
                          </div>
                        )}
                      </div>
                    </AlertDialogDescription>

                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleRepublish}
                      disabled={blockingSelectedCount > 0 || (ackWarningsCount > 0 && !reviewed)}
                      className="bg-amber-600 hover:bg-amber-700 min-h-11"
                    >
                      Limpar e Republicar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </div>
      )}

      {/* Midnight time confirmation dialog */}
      <AlertDialog open={midnightConfirmOpen} onOpenChange={setMidnightConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Jogo da meia-noite (00:00)
            </AlertDialogTitle>
            <AlertDialogDescription>
              {midnightGamesCount > 0 && (
                <>{midnightGamesCount} jogo(s) selecionado(s) com horário às <strong>00:00</strong>.
                Pela regra do dia esportivo, eles acontecem no <strong>fim do dia da programação</strong> (ex.: 00:00 de 07/11 vale 08/11 às 00:00, Brasília) e aparecem por último na lista do dia — a data gravada não muda.
                <br /><br /></>
              )}
              <strong>Verifique as datas no preview</strong> antes de confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingPublishAction(null)}>Voltar e corrigir</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setMidnightConfirmOpen(false);
                if (pendingPublishAction === "republish") executeRepublish();
                else executePublish();
                setPendingPublishAction(null);
              }}
              className="bg-amber-600 hover:bg-amber-700 min-h-11"
            >
              Confirmar e publicar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const EditGameForm = ({
  game,
  onSave,
  onCancel,
}: {
  game: ParsedGame;
  onSave: (updates: Partial<ParsedGame>) => void;
  onCancel: () => void;
}) => {
  const [home, setHome] = useState(game.home_team);
  const [away, setAway] = useState(game.away_team);
  const [comp, setComp] = useState(game.competition);
  const [detail, setDetail] = useState(game.competition_detail);
  const [time, setTime] = useState(game.game_time);
  const [date, setDate] = useState(game.date);
  const [channels, setChannels] = useState(game.channels.join(", "));
  const [sportType, setSportType] = useState<SportType>(
    game.sport_type || detectSportType(game.competition, `${game.home_team} ${game.away_team}`)
  );

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Input value={home} onChange={(e) => setHome(e.target.value)} placeholder="Time casa / Evento" className="h-11 text-xs" />
        <Input value={away} onChange={(e) => setAway(e.target.value)} placeholder="Time visitante (vazio = evento)" className="h-11 text-xs" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Input value={comp} onChange={(e) => setComp(e.target.value)} placeholder="Competição" className="h-11 text-xs" />
        <Input value={time} onChange={(e) => setTime(e.target.value)} placeholder="HH:MM" className="h-11 text-xs" />
        <select
          value={sportType}
          onChange={(e) => setSportType(e.target.value as SportType)}
          className="h-11 text-xs rounded-md border border-input bg-background px-2"
        >
          {(Object.keys(SPORT_EMOJI) as SportType[]).map((st) => (
            <option key={st} value={st}>{SPORT_EMOJI[st]} {SPORT_LABEL[st]}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="Fase (ex: oitavas)" className="h-11 text-xs" />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data do jogo" className="h-11 text-xs" />
      </div>
      <Input value={channels} onChange={(e) => setChannels(e.target.value)} placeholder="Canais separados por vírgula" className="h-11 text-xs" />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() =>
            onSave({
              home_team: home,
              away_team: away,
              competition: comp,
              competition_detail: detail,
              game_time: time,
              date,
              channels: splitChannels(channels),
              sport_type: sportType,
            })
          }
          className="min-h-11 text-xs bg-emerald-600"
        >
          <Check className="h-3 w-3 mr-1" /> Salvar
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} className="min-h-11 text-xs">
          <X className="h-3 w-3 mr-1" /> Cancelar
        </Button>
      </div>
    </div>
  );
};
