import { describe, it, expect } from "vitest";
import { BANNER_PROMPT_MODEL } from "../AdminProgramacao";
import { parseSportTag } from "@/components/admin/ProgramacaoTexto";
import type { SportType } from "@/lib/gameUtils";

/**
 * A lista fechada de tags do prompt de extração precisa cobrir TODOS os
 * esportes do catálogo — esporte fora da lista nunca é emitido pela
 * extração e cai no fallback futebol no parser. (Conferido na verificação
 * de 29/12/2026: os 38 já estavam; este teste trava a regressão.
 * Lote 3 em 01/01/2027: 46 esportes.)
 */
const TAG_POR_ESPORTE: Record<SportType, string> = {
  football: "futebol",
  futsal: "futsal",
  basketball: "basquete",
  tennis: "tenis",
  f1: "f1",
  mma: "mma",
  volleyball: "volei",
  handball: "handebol",
  hockey: "hoquei",
  baseball: "baseball",
  rugby: "rugby",
  surf: "surfe",
  cycling: "ciclismo",
  boxing: "boxe",
  judo: "judo",
  swimming: "natacao",
  golf: "golfe",
  athletics: "atletismo",
  gymnastics: "ginastica",
  esports: "esports",
  american_football: "futebolamericano",
  table_tennis: "tenisdemesa",
  beach_volleyball: "voleidepraia",
  motorcycle: "motogp",
  skate: "skate",
  triathlon: "triatlo",
  climbing: "escalada",
  badminton: "badminton",
  taekwondo: "taekwondo",
  karate: "karate",
  wrestling: "wrestling",
  equestrian: "hipismo",
  rowing: "remo",
  canoeing: "canoagem",
  sailing: "vela",
  fencing: "esgrima",
  archery: "tirocomarco",
  weightlifting: "levantamentodepeso",
  alpine_skiing: "esquialpino",
  snowboard: "snowboard",
  padel: "padel",
  beach_tennis: "beachtennis",
  poker: "poquer",
  snooker: "sinuca",
  darts: "dardos",
  chess: "xadrez",
};

describe("prompt de extração — lista fechada de tags", () => {
  it("cobre os 46 esportes do catálogo", () => {
    expect(Object.keys(TAG_POR_ESPORTE)).toHaveLength(46);
    for (const [sport, tag] of Object.entries(TAG_POR_ESPORTE)) {
      expect(BANNER_PROMPT_MODEL, `tag #${tag} (${sport}) ausente do prompt`).toContain(`#${tag}`);
    }
  });

  it("toda tag do prompt é reconhecida pelo parser no esporte certo", () => {
    for (const [sport, tag] of Object.entries(TAG_POR_ESPORTE)) {
      expect(parseSportTag(`Evento / ⏰ 10h00 / #${tag}`), `#${tag}`).toBe(sport);
    }
  });

  it("#futebolamericano está na lista (nunca #futebol para NFL)", () => {
    expect(BANNER_PROMPT_MODEL).toContain("#futebolamericano");
    expect(parseSportTag("NFL / ⏰ 22h15 / #futebolamericano")).toBe("american_football");
  });
});
