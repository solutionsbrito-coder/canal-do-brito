import { describe, it, expect } from "vitest";
import { groupGamesBySport } from "../agendaGrouping";
import { detectedSport } from "@/components/agenda/public/highlightsCuration";
import { sportEmojiFor, sportLabelFor } from "../gameUtils";
import type { DailyGame } from "@/hooks/useDailyGames";

const g = (over: Partial<DailyGame> = {}): DailyGame => ({
  id: Math.random().toString(),
  date: "2026-12-29",
  home_team: "A",
  away_team: "B",
  competition: "Brasileirão",
  competition_detail: null,
  game_time: "20:00",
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

describe("ordenação por esporte (dia esportivo)", () => {
  it("jogo das 00:00 fecha a seção, não abre", () => {
    const grouped = groupGamesBySport([
      g({ id: "midnight", game_time: "00:00", home_team: "MeiaNoite" }),
      g({ id: "morning", game_time: "10:00", home_team: "Manha" }),
      g({ id: "night", game_time: "23:00", home_team: "Noite" }),
      g({ id: "dawn", game_time: "00:10", home_team: "Madrugada" }),
    ]);
    expect(grouped.football.map((x) => x.id)).toEqual([
      "dawn",
      "morning",
      "night",
      "midnight",
    ]);
  });

  it("ao vivo primeiro e encerrado por último dentro da seção", () => {
    const status = new Map([
      ["ended", "ended"],
      ["live", "live"],
      ["soon", "soon"],
    ] as const);
    const grouped = groupGamesBySport(
      [
        g({ id: "ended", game_time: "10:00" }),
        g({ id: "soon", game_time: "22:00" }),
        g({ id: "live", game_time: "21:00" }),
      ],
      status as never,
    );
    expect(grouped.football.map((x) => x.id)).toEqual(["live", "soon", "ended"]);
  });
});

describe("esporte fora do catálogo", () => {
  it("preserva o sport_type cru em vez de virar futebol", () => {
    const game = g({ sport_type: "curling", competition: "Circuito de Curling" });
    expect(detectedSport(game)).toBe("curling");
    expect(sportLabelFor("curling")).toBe("Curling");
    expect(sportEmojiFor("curling")).toBe("🏆");
  });

  it("esporte conhecido mantém rótulo e emoji do catálogo", () => {
    expect(sportLabelFor("football")).toBe("Futebol");
    expect(sportEmojiFor("football")).toBe("⚽");
    expect(detectedSport(g({ sport_type: "football" }))).toBe("football");
  });
});
