import {
  LOGO_REGISTRY,
  normalizeChannelName,
  type LogoKey,
} from "@/components/public/channelLogos";

/**
 * Sugestão de logo da biblioteca embutida a partir do nome digitado.
 *
 * Pontuação por semelhança entre o nome normalizado do canal e a chave/
 * rótulo de cada logo: igualdade > prefixo > contém > distância de edição
 * pequena. Retorna até `limit` sugestões, da mais provável para a menos.
 */

export type LogoSuggestion = {
  key: LogoKey;
  label: string;
  src: string;
  score: number;
};

/** Levenshtein simples (capped). */
function distance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let row = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      row = Math.min(row, dp[i][j]);
    }
    if (row > max) return max + 1;
  }
  return dp[a.length][b.length];
}

function scoreAgainst(norm: string, candidate: string): number {
  if (!norm || !candidate) return 0;
  if (norm === candidate) return 100;
  // Variante com sufixo/prefixo: "espn2" ~ "espn", "youtube cazetv" ~ "cazetv".
  if (norm.startsWith(candidate) || candidate.startsWith(norm)) {
    const rest = Math.abs(norm.length - candidate.length);
    return rest <= 6 ? 80 - rest : 0;
  }
  if (candidate.length >= 4 && norm.includes(candidate)) return 70;
  if (norm.length >= 4 && candidate.includes(norm)) return 65;
  const max = candidate.length >= 8 ? 2 : 1;
  const d = distance(norm, candidate, max);
  if (d <= max) return 60 - d * 5;
  return 0;
}

export function suggestLibraryLogos(name: string, limit = 4): LogoSuggestion[] {
  const norm = normalizeChannelName(name);
  if (norm.length < 3) return [];
  const out: LogoSuggestion[] = [];
  for (const [key, entry] of Object.entries(LOGO_REGISTRY)) {
    const score = Math.max(
      scoreAgainst(norm, normalizeChannelName(key)),
      scoreAgainst(norm, normalizeChannelName(entry.label)),
    );
    if (score > 0) {
      out.push({ key: key as LogoKey, label: entry.label, src: entry.src, score });
    }
  }
  out.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  return out.slice(0, limit);
}
