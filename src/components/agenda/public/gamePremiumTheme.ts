import type { SportType } from "@/lib/gameUtils";

export type SportTheme = {
  /** hex accent — borda lateral e ícone */
  accent: string;
  /** rgba glow para shadows */
  glow: string;
};

export const SPORT_THEME: Record<SportType, SportTheme> = {
  football:   { accent: "#00ff87", glow: "0,255,135" },
  basketball: { accent: "#ff8a3d", glow: "255,138,61" },
  tennis:     { accent: "#a78bfa", glow: "167,139,250" },
  volleyball: { accent: "#fbbf24", glow: "251,191,36" },
  mma:        { accent: "#ff5252", glow: "255,82,82" },
  boxing:     { accent: "#ff5252", glow: "255,82,82" },
  judo:       { accent: "#f97316", glow: "249,115,22" },
  f1:         { accent: "#e10600", glow: "225,6,0" },
  hockey:     { accent: "#60a5fa", glow: "96,165,250" },
  baseball:   { accent: "#f97316", glow: "249,115,22" },
  rugby:      { accent: "#3b82f6", glow: "59,130,246" },
  surf:       { accent: "#06b6d4", glow: "6,182,212" },
  cycling:    { accent: "#facc15", glow: "250,204,21" },
  swimming:   { accent: "#38bdf8", glow: "56,189,248" },
  golf:       { accent: "#84cc16", glow: "132,204,22" },
  futsal:     { accent: "#22d3ee", glow: "34,211,238" },
  handball:   { accent: "#f472b6", glow: "244,114,182" },
  athletics:  { accent: "#fb923c", glow: "251,146,60" },
  gymnastics: { accent: "#f472b6", glow: "244,114,182" },
  esports:    { accent: "#8b5cf6", glow: "139,92,246" },
  american_football: { accent: "#a16207", glow: "161,98,7" },
  table_tennis: { accent: "#f43f5e", glow: "244,63,94" },
  beach_volleyball: { accent: "#f59e0b", glow: "245,158,11" },
  motorcycle: { accent: "#dc2626", glow: "220,38,38" },
  skate:      { accent: "#84cc16", glow: "132,204,22" },
  triathlon:  { accent: "#0ea5e9", glow: "14,165,233" },
  climbing:   { accent: "#a3a380", glow: "163,163,128" },
  badminton:  { accent: "#34d399", glow: "52,211,153" },
  taekwondo:  { accent: "#2563eb", glow: "37,99,235" },
  karate:     { accent: "#b91c1c", glow: "185,28,28" },
  wrestling:  { accent: "#7c3aed", glow: "124,58,237" },
  equestrian: { accent: "#92400e", glow: "146,64,14" },
  rowing:     { accent: "#0891b2", glow: "8,145,178" },
  canoeing:   { accent: "#059669", glow: "5,150,105" },
  sailing:    { accent: "#0284c7", glow: "2,132,199" },
  fencing:    { accent: "#94a3b8", glow: "148,163,184" },
  archery:    { accent: "#65a30d", glow: "101,163,13" },
  weightlifting: { accent: "#57534e", glow: "87,83,78" },
  alpine_skiing: { accent: "#7dd3fc", glow: "125,211,252" },
  snowboard:  { accent: "#a5b4fc", glow: "165,180,252" },
  padel:      { accent: "#4ade80", glow: "74,222,128" },
  beach_tennis: { accent: "#fb7185", glow: "251,113,133" },
  poker:      { accent: "#15803d", glow: "21,128,61" },
  snooker:    { accent: "#166534", glow: "22,101,52" },
  darts:      { accent: "#dc2626", glow: "220,38,38" },
  chess:      { accent: "#e5e7eb", glow: "229,231,235" },
};

export function themeFor(sport: string): SportTheme {
  return SPORT_THEME[sport as SportType] ?? SPORT_THEME.football;
}
