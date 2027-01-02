import { describe, it, expect } from "vitest";
import { parseScheduleText, parseSportTag, stripSportTags } from "../ProgramacaoTexto";

const TEXT = `📅 Dia 08/08

MotoGP — GP da Grã-Bretanha (Classificação)
🏎️ MotoGP / ⏰ 07h50 / #motogp
📺 ESPN 4

Brasil x ARG ou CHI
🏐 Copa Sul-Americana Masc. (Semifinal) / ⏰ 21h30 / #volei
📺 SporTV 2

Mateusz Gamrot x Quillan Salkilld
🥊 UFC Fight Night (Luta Principal) / ⏰ 21h00 / #mma
📺 UFC Fight Pass

Bubba Wallace x Field
🏎️ Nascar O'Reilly (Corrida) / ⏰ 16h00 / #nascar
📺 Band

Santo André x Jaraguá
🥅 LNF Futsal / ⏰ 19h00 / #futsal
📺 SporTV

Camp. Mundial Sub-20 — Dia 4
🏃 Atletismo / ⏰ 13h00 / #atletismo
📺 SporTV 3
`;

describe("tags #esporte", () => {
  const games = parseScheduleText(TEXT, "2026-08-08");
  const bySport = (home: string) => games.find((g) => g.home_team.startsWith(home));

  it("parseSportTag reconhece slugs canônicos e acentuados", () => {
    expect(parseSportTag("🏐 Copa / ⏰ 21h30 / #volei")).toBe("volleyball");
    expect(parseSportTag("x / #Ginástica")).toBe("gymnastics");
    expect(parseSportTag("sem tag aqui")).toBeNull();
  });

  it("stripSportTags remove a tag e o separador", () => {
    expect(stripSportTags("🏐 Copa Sul-Americana Masc. / ⏰ 21h30 / #volei"))
      .toBe("🏐 Copa Sul-Americana Masc. / ⏰ 21h30");
  });

  it("classifica todos os eventos pela tag", () => {
    expect(bySport("Brasil")?.sport_type).toBe("volleyball");
    expect(bySport("Mateusz")?.sport_type).toBe("mma");
    expect(bySport("Bubba")?.sport_type).toBe("f1");
    expect(bySport("Santo André")?.sport_type).toBe("futsal");
    expect(bySport("Camp. Mundial")?.sport_type).toBe("athletics");
    expect(bySport("MotoGP")?.sport_type).toBe("motorcycle");
  });

  it("marca a origem como tag", () => {
    expect(games.every((g) => g.sportSource === "tag")).toBe(true);
  });

  it("não deixa a tag vazar para competição, times ou horário", () => {
    for (const g of games) {
      expect(`${g.home_team} ${g.away_team} ${g.competition} ${g.competition_detail}`).not.toContain("#");
      expect(g.game_time).not.toBe("00:00");
      expect(g.competition.trim().length).toBeGreaterThan(0);
    }
    expect(bySport("Brasil")?.competition).toBe("Copa Sul-Americana Masc.");
    expect(bySport("Brasil")?.competition_detail).toBe("Semifinal");
  });
});

describe("tags #esporte — catálogo lote 1+2 (28/12/2026)", () => {
  it("reconhece as hashtags do lote 1", () => {
    expect(parseSportTag("🏈 NFL / ⏰ 22h15 / #futebolamericano")).toBe("american_football");
    expect(parseSportTag("🏈 NFL / ⏰ 22h15 / #nfl")).toBe("american_football");
    expect(parseSportTag("🏓 WTT / ⏰ 10h00 / #tenisdemesa")).toBe("table_tennis");
    expect(parseSportTag("🏖️ Elite16 / ⏰ 10h00 / #voleidepraia")).toBe("beach_volleyball");
    expect(parseSportTag("🏍️ MotoGP / ⏰ 10h00 / #motogp")).toBe("motorcycle");
    expect(parseSportTag("🏍️ Moto2 / ⏰ 10h00 / #moto2")).toBe("motorcycle");
    // #football continua sendo futebol (soccer), nunca futebol americano.
    expect(parseSportTag("⚽ Premier League / ⏰ 10h00 / #football")).toBe("football");
  });

  it("reconhece as hashtags do lote 2", () => {
    const cases: [string, string][] = [
      ["#skate", "skate"], ["#triatlo", "triathlon"], ["#escalada", "climbing"],
      ["#badminton", "badminton"], ["#taekwondo", "taekwondo"], ["#karate", "karate"],
      ["#wrestling", "wrestling"], ["#hipismo", "equestrian"], ["#remo", "rowing"],
      ["#canoagem", "canoeing"], ["#vela", "sailing"], ["#esgrima", "fencing"],
      ["#tirocomarco", "archery"], ["#levantamentodepeso", "weightlifting"],
    ];
    for (const [tag, sport] of cases) {
      expect(parseSportTag(`Competição / ⏰ 10h00 / ${tag}`)).toBe(sport);
    }
  });

  it("classifica futebol americano pela tag sem vazar a hashtag", () => {
    const text = `📅 Dia 28/12

Kansas City Chiefs x Buffalo Bills
🏈 NFL / ⏰ 22h15 / #futebolamericano
📺 ESPN 2`;
    const games = parseScheduleText(text, "2026-12-28");
    expect(games).toHaveLength(1);
    expect(games[0].sport_type).toBe("american_football");
    expect(games[0].sportSource).toBe("tag");
    expect(games[0].competition).toBe("NFL");
    expect(`${games[0].home_team} ${games[0].away_team}`).not.toContain("#");
  });
});

describe("tags #esporte — catálogo lote 3 (01/01/2027)", () => {
  it("reconhece as hashtags do lote 3", () => {
    const cases: [string, string][] = [
      ["#esquialpino", "alpine_skiing"], ["#esqui", "alpine_skiing"],
      ["#snowboard", "snowboard"], ["#padel", "padel"],
      ["#beachtennis", "beach_tennis"], ["#poquer", "poker"],
      ["#poker", "poker"], ["#sinuca", "snooker"], ["#bilhar", "snooker"],
      ["#dardos", "darts"], ["#xadrez", "chess"],
    ];
    for (const [tag, sport] of cases) {
      expect(parseSportTag(`Competição / ⏰ 10h00 / ${tag}`)).toBe(sport);
    }
  });

  it("linha exata do esqui de 02/01/2027 importa inteira", () => {
    const text = `📅 Dia 02/01

Copa do Mundo - Kranjska Gora-ESL, 2ª descida às 9h (Lucas Braathen)
⛷️ Esqui Alpino / ⏰ 06h00 / #esquialpino
📺 YouTube CazéTV`;
    const games = parseScheduleText(text, "2027-01-02");
    expect(games).toHaveLength(1);
    expect(games[0].sport_type).toBe("alpine_skiing");
    expect(games[0].sportSource).toBe("tag");
    expect(games[0].home_team).toContain("Kranjska Gora");
    expect(games[0].home_team).toContain("Lucas Braathen");
    expect(games[0].competition).toBe("Esqui Alpino");
    expect(games[0].game_time).toBe("06:00");
    expect(games[0].unknownSportTags ?? []).toHaveLength(0);
  });

  it("importa cada esporte novo pela tag", () => {
    const text = `📅 Dia 03/01

Dupla A x Dupla B
🎾 Premier Padel / ⏰ 10h00 / #padel
📺 YouTube

Dupla C x Dupla D
🏖️ Beach Tennis ITF / ⏰ 11h00 / #beachtennis
📺 YouTube

Mesa Final — WSOP
♠️ Pôquer / ⏰ 20h00 / #poquer
📺 YouTube

Jogador A x Jogador B
🎱 Sinuca Mundial / ⏰ 15h00 / #sinuca
📺 YouTube

Jogador C x Jogador D
🎯 Dardos PDC / ⏰ 16h00 / #dardos
📺 YouTube

Magnus Carlsen x Hikaru Nakamura
♟️ Xadrez Candidatos / ⏰ 14h00 / #xadrez
📺 YouTube

Halfpipe — Final
🏂 Snowboard / ⏰ 09h00 / #snowboard
📺 YouTube`;
    const games = parseScheduleText(text, "2027-01-03");
    expect(games.map((g) => g.sport_type)).toEqual([
      "padel", "beach_tennis", "poker", "snooker", "darts", "chess", "snowboard",
    ]);
    for (const g of games) {
      expect(g.unknownSportTags ?? []).toHaveLength(0);
    }
  });

  it("#esquiaquatico continua desconhecida e avisa", () => {
    const text = `📅 Dia 03/01

Prova de Wakeboard
🏄 Esqui Aquático / ⏰ 10h00 / #esquiaquatico
📺 YouTube`;
    const games = parseScheduleText(text, "2027-01-03");
    expect(games).toHaveLength(1);
    expect(games[0].sport_type).not.toBe("alpine_skiing");
    expect(games[0].unknownSportTags).toContain("#esquiaquatico");
  });
});
