import { describe, it, expect } from "vitest";
import {
  buildReadyTexts, buildNovidadeWhatsAppText,
  storeDivulgarPrefill, consumeDivulgarPrefill, sortNewestFirst,
  DIVULGAR_STORAGE_KEY,
} from "../whatsapp/readyTexts";
import type { DailyGame } from "@/hooks/useDailyGames";
import type { NewsRelease } from "@/hooks/useNewsReleases";
import type { GameStatus } from "@/lib/gameUtils";

const TODAY = "2026-12-29"; // terça-feira
const TOMORROW = "2026-12-30";
const NOW = new Date("2026-12-29T22:00:00-03:00");

const game = (over: Partial<DailyGame> = {}): DailyGame => ({
  id: Math.random().toString(),
  date: TODAY,
  home_team: "Flamengo",
  away_team: "Palmeiras",
  competition: "Brasileirão",
  competition_detail: null,
  game_time: "21:30:00",
  channels: ["Globo"],
  is_live: false,
  is_womens: false,
  active: true,
  archived: false,
  status_short: "NS",
  elapsed_minutes: null,
  publish_at: null,
  sport_type: "football",
  created_at: "",
  ...over,
});

const news = (over: Partial<NewsRelease> = {}): NewsRelease => ({
  id: Math.random().toString(),
  title: "Duna 2",
  content_type: "movie",
  badge_type: "novidade",
  image_url: null,
  overview: null,
  year: 2024,
  rating: 8.2,
  tmdb_id: 1,
  active: true,
  display_order: 0,
  added_by: null,
  created_at: "2026-12-28T12:00:00-03:00",
  genres: "Ficção",
  runtime: 165,
  seasons: null,
  tagline: null,
  backdrop_url: null,
  publish_at: null,
  expires_at: null,
  ...over,
});

const statusByTime = (liveTimes: string[]) =>
  (g: DailyGame): GameStatus => (liveTimes.includes(g.game_time.slice(0, 5)) ? "live" : "upcoming");

const byId = (texts: ReturnType<typeof buildReadyTexts>, id: string) =>
  texts.find((t) => t.id === id)!;

describe("textos prontos dinâmicos e honestos", () => {
  it("preenche data, contagem real e próximos jogos de hoje", () => {
    const games = [
      game({ game_time: "19:00:00", home_team: "Corinthians", away_team: "São Paulo" }),
      game({ game_time: "21:30:00" }),
      // duplicado + arquivado não inflam a contagem (regra do compositor)
      game({ game_time: "21:30:00" }),
      game({ game_time: "16:00:00", home_team: "Grêmio", away_team: "Inter", archived: true }),
    ];
    const texts = buildReadyTexts({
      games, dateStr: TODAY, todayStr: TODAY,
      news: [news(), news({ title: "Série X", content_type: "series" })],
      now: NOW, statusOf: statusByTime([]),
    });

    const geral = byId(texts, "geral");
    expect(geral.text).toContain("29/12");
    expect(geral.text).toContain("2 jogos hoje");
    expect(geral.text).toContain("19:00 - Corinthians x São Paulo");
    expect(geral.text).toContain("2 novidades de filmes e séries");
    expect(geral.unavailableReason).toBeUndefined();

    const jogos = byId(texts, "jogos");
    expect(jogos.text).toContain("São 2 jogos na agenda");
    expect(jogos.text).not.toContain("Atualizados");
  });

  it("ao vivo só quando há jogo rolando; sem live, indisponível e sem promessa", () => {
    const games = [game({ game_time: "21:30:00" }), game({ game_time: "23:00:00", home_team: "Bahia", away_team: "Vitória" })];

    const comLive = buildReadyTexts({
      games, dateStr: TODAY, todayStr: TODAY, news: [], now: NOW,
      statusOf: statusByTime(["21:30"]),
    });
    expect(byId(comLive, "aovivo").text).toContain("1 jogo rolando");
    expect(byId(comLive, "aovivo").text).toContain("Flamengo x Palmeiras");
    expect(byId(comLive, "aovivo").unavailableReason).toBeUndefined();
    expect(byId(comLive, "geral").text).toContain("1 ao vivo agora");

    const semLive = buildReadyTexts({
      games, dateStr: TODAY, todayStr: TODAY, news: [], now: NOW,
      statusOf: statusByTime([]),
    });
    const aovivo = byId(semLive, "aovivo");
    expect(aovivo.text).toContain("não há jogo ao vivo");
    expect(aovivo.text).not.toContain("rolando");
    expect(aovivo.unavailableReason).toMatch(/Nenhum jogo ao vivo/);
    expect(byId(semLive, "geral").text).not.toContain("ao vivo agora");
  });

  it("agenda vazia: diz que não há jogos e desabilita jogos/geral sem novidades", () => {
    const texts = buildReadyTexts({
      games: [], dateStr: TODAY, todayStr: TODAY, news: [], now: NOW,
      statusOf: statusByTime([]),
    });
    expect(byId(texts, "jogos").text).toContain("Ainda não há jogos publicados hoje");
    expect(byId(texts, "jogos").unavailableReason).toBeTruthy();
    expect(byId(texts, "geral").unavailableReason).toBeTruthy();
    expect(byId(texts, "novidades").unavailableReason).toBeTruthy();
    expect(byId(texts, "entretenimento").unavailableReason).toBeTruthy();
    for (const t of texts) {
      expect(t.text).not.toMatch(/lançamentos do dia|recém-adicionados|Atualizados/);
    }
  });

  it("data futura: fala do dia certo e ao vivo fica indisponível", () => {
    const texts = buildReadyTexts({
      games: [game({ date: TOMORROW })], dateStr: TOMORROW, todayStr: TODAY,
      news: [], now: NOW, statusOf: statusByTime(["21:30"]),
    });
    expect(byId(texts, "jogos").text).toContain("30/12");
    expect(byId(texts, "jogos").text).not.toContain("de Hoje");
    expect(byId(texts, "aovivo").unavailableReason).toMatch(/só vale para a programação de hoje/);
    expect(byId(texts, "aovivo").text).not.toContain("rolando");
  });

  it("novidades: 'da semana' só com item dos últimos 7 dias, títulos reais e recentes primeiro", () => {
    const recentes = buildReadyTexts({
      games: [], dateStr: TODAY, todayStr: TODAY, now: NOW, statusOf: statusByTime([]),
      news: [
        news({ title: "Antigo da semana", created_at: "2026-12-24T12:00:00-03:00" }),
        news({ title: "Novíssimo", created_at: "2026-12-29T10:00:00-03:00" }),
        news({ title: "Velho", created_at: "2026-11-01T12:00:00-03:00" }),
      ],
    });
    const nov = byId(recentes, "novidades");
    expect(nov.text).toContain("Novidades da Semana — 2 títulos novos");
    expect(nov.text.indexOf("Novíssimo")).toBeLessThan(nov.text.indexOf("Antigo da semana"));
    expect(nov.text).not.toContain("Velho");

    const soVelhas = buildReadyTexts({
      games: [], dateStr: TODAY, todayStr: TODAY, now: NOW, statusOf: statusByTime([]),
      news: [news({ title: "Clássico", created_at: "2026-11-01T12:00:00-03:00" })],
    });
    expect(byId(soVelhas, "novidades").text).toContain("Novidades do Catálogo");
    expect(byId(soVelhas, "novidades").text).not.toContain("da Semana");
    expect(byId(soVelhas, "entretenimento").text).not.toMatch(/do dia|lançamentos/);
  });

  it("dado ainda carregando (undefined): omite contagens em vez de inventar", () => {
    const texts = buildReadyTexts({
      games: undefined, dateStr: TODAY, todayStr: TODAY, news: undefined,
      now: NOW, statusOf: statusByTime([]),
    });
    expect(byId(texts, "geral").text).not.toMatch(/\d+ jogos/);
    expect(byId(texts, "jogos").unavailableReason).toBeUndefined();
    expect(byId(texts, "novidades").text).not.toMatch(/\d+ título/);
  });
});

describe("divulgar novidade (texto + handoff)", () => {
  it("monta texto só com dados reais do item e {LINK} para o compositor", () => {
    const text = buildNovidadeWhatsAppText(news({
      title: "Estreia X", badge_type: "estreia", year: 2026, rating: 7.5,
      genres: "Ação", runtime: 110, tagline: "A frase",
    }));
    expect(text).toContain("Estreia no Canal do Brito");
    expect(text).toContain("*Estreia X* (2026)");
    expect(text).toContain("⭐ 7.5");
    expect(text).toContain("Ação");
    expect(text).toContain("1h 50min");
    expect(text).toContain("{LINK}");
  });

  it("omite meta ausente (sem nota/gênero inventados)", () => {
    const text = buildNovidadeWhatsAppText(news({
      rating: null, genres: null, runtime: null, year: null, content_type: "series", seasons: 2,
    }));
    expect(text).not.toContain("⭐");
    expect(text).toContain("2 temporadas");
    expect(text).toContain("📺 *Duna 2*");
  });

  it("handoff é de uso único: grava, lê e apaga", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    expect(storeDivulgarPrefill(storage, news({ title: "Filme Y" }))).toBe(true);
    expect(store.has(DIVULGAR_STORAGE_KEY)).toBe(true);

    const first = consumeDivulgarPrefill(storage);
    expect(first?.title).toBe("Filme Y");
    expect(first?.text).toContain("Filme Y");
    expect(store.has(DIVULGAR_STORAGE_KEY)).toBe(false);
    expect(consumeDivulgarPrefill(storage)).toBeNull();
  });

  it("prefill corrompido é ignorado (e apagado)", () => {
    const store = new Map([[DIVULGAR_STORAGE_KEY, "{quebrado"]]);
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => { store.delete(k); },
    };
    expect(consumeDivulgarPrefill(storage)).toBeNull();
    expect(store.size).toBe(0);
  });
});

describe("sortNewestFirst", () => {
  it("ordena por created_at desc, sem data por último, sem mutar a entrada", () => {
    const items = [
      { id: "a", created_at: "2026-12-01T00:00:00Z" },
      { id: "b", created_at: null },
      { id: "c", created_at: "2026-12-29T00:00:00Z" },
    ];
    expect(sortNewestFirst(items).map((i) => i.id)).toEqual(["c", "a", "b"]);
    expect(items.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
});
