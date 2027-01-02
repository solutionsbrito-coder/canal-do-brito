import { describe, it, expect } from "vitest";
import {
  parseScheduleText,
  parseScheduleTextDetailed,
  buildPreviewRows,
  getBlockingErrors,
  getGameWarnings,
  resolveScheduleDate,
  extractGameTime,
  isValidGameTime,
} from "../ProgramacaoTexto";
import { computeReclassifyPreview } from "../DailyGamesManager";

/**
 * Lote A — "Nada some em silêncio" (itens 1 e 4).
 * Item 1: parser íntegro. Item 4: prévia do re-classificar.
 */
describe("Lote A item 1 — horário ausente/inválido é erro bloqueante", () => {
  it("sem horário no texto: game_time vazio (não 00:00) e erro bloqueante", () => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão
📺 Sportv`,
      "2026-12-29",
    );
    expect(games).toHaveLength(1);
    expect(games[0].game_time).toBe("");
    expect(games[0].game_time).not.toBe("00:00");
    expect(getBlockingErrors(games[0]).join(" ")).toMatch(/Sem horário/);
    const warnings = getGameWarnings(games[0]);
    expect(warnings.some((w) => w.level === "error" && w.code === "no-time")).toBe(true);
  });

  it("linha de relógio sem horário legível (⏰ a definir) também bloqueia", () => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão
⏰ a definir
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].game_time).toBe("");
    expect(getBlockingErrors(games[0]).length).toBeGreaterThan(0);
  });

  it.each(["25h70", "19h60", "24h00"])("horário inválido %s bloqueia e não vira horário", (bad) => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão / ⏰ ${bad}
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].game_time).toBe("");
    expect(getBlockingErrors(games[0]).join(" ")).toMatch(/Horário inválido/);
    expect(getGameWarnings(games[0]).some((w) => w.code === "invalid-time" && w.level === "error")).toBe(true);
  });

  it("horário malformado após ⏰ (9h5) bloqueia", () => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão
⏰ 9h5
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].game_time).toBe("");
    expect(getBlockingErrors(games[0]).join(" ")).toMatch(/Horário inválido/);
  });

  it("00:00 explícito continua válido (fim do dia), sem erro bloqueante", () => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 00h00
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].game_time).toBe("00:00");
    expect(getBlockingErrors(games[0])).toEqual([]);
    expect(getGameWarnings(games[0]).some((w) => w.code === "dawn")).toBe(true);
    const rows = buildPreviewRows(games);
    expect(rows[0].isDawn).toBe(true);
    expect(rows[0].error).toBeNull();
  });

  it("prévia ao vivo marca o erro do jogo sem horário", () => {
    const games = parseScheduleText(
      `Flamengo x Palmeiras
🏆 Brasileirão
📺 Sportv`,
      "2026-12-29",
    );
    const rows = buildPreviewRows(games);
    expect(rows[0].gameTime).toBe("—");
    expect(rows[0].isDawn).toBe(false);
    expect(rows[0].error).toMatch(/Sem horário/);
  });

  it("confronto inline (formato C) sem horário vira jogo bloqueado, não some", () => {
    const games = parseScheduleText(
      `🏀 Basquete — Jogos do Dia (29/12)
Lakers x Celtics — ESPN 2 — 21:00
Flamengo x Palmeiras — Sportv`,
      "2026-12-29",
    );
    const flamengo = games.find((g) => g.home_team.includes("Flamengo"));
    expect(flamengo).toBeDefined();
    expect(flamengo!.game_time).toBe("");
    expect(getBlockingErrors(flamengo!).join(" ")).toMatch(/Sem horário/);
  });

  it("horário inválido no formato inline e na linha única também bloqueia", () => {
    const inline = parseScheduleText(
      `🏀 Basquete — Jogos do Dia (29/12)
Lakers x Celtics — ESPN 2 — 25:70`,
      "2026-12-29",
    );
    expect(inline[0].game_time).toBe("");
    expect(getBlockingErrors(inline[0]).join(" ")).toMatch(/Horário inválido/);

    const single = parseScheduleText(
      `Moto3 — GP 🏎️ MotoGP / ⏰ 25h70 📺 ESPN 4`,
      "2026-12-29",
    );
    expect(single[0].game_time).toBe("");
    expect(getBlockingErrors(single[0]).join(" ")).toMatch(/Horário inválido/);
  });

  it("extractGameTime / isValidGameTime distinguem ausente, inválido e 00:00", () => {
    expect(extractGameTime("🏆 Liga")).toEqual({ game_time: "", timeError: null, found: false });
    expect(extractGameTime("⏰ 00h00").game_time).toBe("00:00");
    expect(extractGameTime("⏰ 25h00").timeError).toMatch(/inválido/);
    expect(isValidGameTime("00:00")).toBe(true);
    expect(isValidGameTime("23:59")).toBe(true);
    expect(isValidGameTime("24:00")).toBe(false);
    expect(isValidGameTime("")).toBe(false);
  });
});

describe("Lote A item 1 — data real com virada de ano", () => {
  it("02/01 colado no fim de dezembro cai no ano seguinte", () => {
    const games = parseScheduleText(
      `📅 Dia 02/01
Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].date).toBe("2027-01-02");
    expect(getBlockingErrors(games[0])).toEqual([]);
  });

  it("30/12 colado no início de janeiro cai no ano anterior", () => {
    const games = parseScheduleText(
      `📅 Dia 30/12
Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv`,
      "2027-01-02",
    );
    expect(games[0].date).toBe("2026-12-30");
  });

  it("ano explícito no texto é respeitado", () => {
    expect(resolveScheduleDate(2, 1, "2026-12-29", 2028).date).toBe("2028-01-02");
    const games = parseScheduleText(
      `📅 Dia 02/01/2028
Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv`,
      "2026-12-29",
    );
    expect(games[0].date).toBe("2028-01-02");
  });

  it("31/02 é erro bloqueante, não rola para março", () => {
    const { games, ignoredLines } = parseScheduleTextDetailed(
      `📅 Dia 31/02
Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv`,
      "2026-12-29",
    );
    expect(games).toHaveLength(1);
    expect(games[0].date).not.toMatch(/-03-/);
    expect(getBlockingErrors(games[0]).join(" ")).toMatch(/Data inválida.*31\/02/);
    expect(getGameWarnings(games[0]).some((w) => w.code === "invalid-date" && w.level === "error")).toBe(true);
    expect(ignoredLines.some((l) => l.line.includes("31/02"))).toBe(true);
  });

  it("31/04 inválido; 29/02 resolve para o ano bissexto próximo", () => {
    expect(resolveScheduleDate(31, 4, "2026-04-01").error).toMatch(/Data inválida/);
    expect(resolveScheduleDate(29, 2, "2027-12-01").date).toBe("2028-02-29");
    expect(resolveScheduleDate(20, 3, "2026-03-19").date).toBe("2026-03-20");
  });
});

describe("Lote A item 1 — tag #esporte desconhecida avisa", () => {
  it("#curling fica registrado, sai do texto e gera aviso contado", () => {
    const games = parseScheduleText(
      `Dupla A x Dupla B
🏆 Circuito Mundial / ⏰ 10h00 / #curling
📺 YouTube`,
      "2026-12-29",
    );
    expect(games[0].unknownSportTags).toEqual(["#curling"]);
    expect(games[0].competition).not.toContain("#curling");
    // Cai na detecção comum (futebol), mas NÃO em silêncio:
    expect(games[0].sport_type).toBe("football");
    const warning = getGameWarnings(games[0]).find((w) => w.code === "unknown-sport-tag");
    expect(warning).toBeDefined();
    expect(warning!.level).toBe("warn");
    expect(warning!.label).toContain("#curling");
    // Aviso não é erro bloqueante: publica só com o checkbox de revisão.
    expect(getBlockingErrors(games[0])).toEqual([]);
  });

  it("tag desconhecida no título também é registrada e removida", () => {
    const games = parseScheduleText(
      `Final do Torneio #curling
🏆 Torneio Nacional / ⏰ 20h00
📺 BandSports`,
      "2026-12-29",
    );
    expect(games[0].unknownSportTags).toEqual(["#curling"]);
    expect(games[0].home_team).not.toContain("#curling");
  });

  it("tag conhecida não gera aviso de tag desconhecida", () => {
    const games = parseScheduleText(
      `Dupla A x Dupla B
🏐 Superliga / ⏰ 21h30 / #volei
📺 Sportv 2`,
      "2026-12-29",
    );
    expect(games[0].sport_type).toBe("volleyball");
    expect(games[0].unknownSportTags).toBeUndefined();
    expect(getGameWarnings(games[0]).some((w) => w.code === "unknown-sport-tag")).toBe(false);
  });
});

describe("Lote A item 1 — linhas ignoradas são reportadas com motivo", () => {
  it("linha solta, metadado órfão e confronto sem metadados aparecem na lista", () => {
    const { games, ignoredLines } = parseScheduleTextDetailed(
      `Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv
FUTEBOL
📺 ESPN
Observação solta qualquer
Time X x Time Y`,
      "2026-12-29",
    );
    expect(games).toHaveLength(1);
    const byLine = new Map(ignoredLines.map((l) => [l.line, l.reason]));
    expect(byLine.get("📺 ESPN")).toMatch(/sem jogo correspondente/);
    expect(byLine.get("Observação solta qualquer")).toMatch(/não reconhecida/);
    expect(byLine.get("Time X x Time Y")).toMatch(/não virou jogo/);
    // Cabeçalho de seção é aproveitado (contexto), não é "ignorado":
    expect(byLine.has("FUTEBOL")).toBe(false);
  });

  it("placeholder 'nenhum jogo' é reportado", () => {
    const { games, ignoredLines } = parseScheduleTextDetailed(
      `Nenhum jogo identificado na imagem.`,
      "2026-12-29",
    );
    expect(games).toHaveLength(0);
    expect(ignoredLines).toHaveLength(1);
    expect(ignoredLines[0].reason).toMatch(/nenhum jogo/);
  });

  it("divisória e rodapé do formato inline são reportados", () => {
    const { games, ignoredLines } = parseScheduleTextDetailed(
      `🏀 Basquete — Jogos do Dia (29/12)
Lakers x Celtics — ESPN 2 — 21:00
---
📞 Contato da agenda`,
      "2026-12-29",
    );
    expect(games).toHaveLength(1);
    expect(ignoredLines.map((l) => l.line)).toEqual(
      expect.arrayContaining(["---", "📞 Contato da agenda"]),
    );
  });

  it("texto limpo não gera linhas ignoradas", () => {
    const { games, ignoredLines } = parseScheduleTextDetailed(
      `📅 Dia 29/12
Flamengo x Palmeiras
🏆 Brasileirão / ⏰ 19h00
📺 Sportv`,
      "2026-12-29",
    );
    expect(games).toHaveLength(1);
    expect(ignoredLines).toEqual([]);
  });
});

describe("Lote A item 4 — prévia do re-classificar (sem escrever)", () => {
  it("conta mudanças, resume de→para e expõe o rebaixamento para futebol", () => {
    const preview = computeReclassifyPreview([
      // Classificado por tag/manual; o nome não revela → rebaixaria p/ futebol
      { id: "1", home_team: "Dupla A", away_team: "Dupla B", competition: "Circuito Mundial", sport_type: "tennis" },
      { id: "2", home_team: "Lakers", away_team: "Celtics", competition: "NBA", sport_type: "basketball" },
      { id: "3", home_team: "Flamengo", away_team: "Palmeiras", competition: "Brasileirão", sport_type: "football" },
      { id: "4", home_team: "UFC 300", away_team: "", competition: "Card principal", sport_type: "football" },
      { id: "5", home_team: "Time C", away_team: "Time D", competition: "Liga qualquer", sport_type: null },
    ]);
    expect(preview.scanned).toBe(5);
    expect(preview.changes.map((c) => c.id)).toEqual(["1", "4"]);
    expect(preview.summary).toEqual(
      expect.arrayContaining([
        { from: "tennis", to: "football", count: 1 },
        { from: "football", to: "mma", count: 1 },
      ]),
    );
    const downgrade = preview.changes.find((c) => c.id === "1");
    expect(downgrade).toMatchObject({ from: "tennis", to: "football", label: "Dupla A x Dupla B" });
  });

  it("sem divergência, nenhuma mudança (nada a confirmar)", () => {
    const preview = computeReclassifyPreview([
      { id: "1", home_team: "Flamengo", away_team: "Palmeiras", competition: "Brasileirão", sport_type: "football" },
      { id: "2", home_team: "Lakers", away_team: "Celtics", competition: "NBA", sport_type: "basketball" },
    ]);
    expect(preview.changes).toEqual([]);
    expect(preview.summary).toEqual([]);
  });
});
