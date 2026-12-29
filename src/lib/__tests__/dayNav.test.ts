import { describe, it, expect } from "vitest";
import {
  agendaTitleFor,
  allowedScheduleDates,
  isAllowedScheduleDate,
  visibleDayNavItems,
} from "../dayNav";

describe("navegação de dias", () => {
  const today = "2026-12-29";

  it("janela ontem até +7 dias", () => {
    const dates = allowedScheduleDates(today);
    expect(dates[0]).toBe("2026-12-28");
    expect(dates[dates.length - 1]).toBe("2027-01-05");
    expect(isAllowedScheduleDate("2026-12-30", today)).toBe(true);
    expect(isAllowedScheduleDate("2027-01-06", today)).toBe(false);
    expect(isAllowedScheduleDate("2026-12-27", today)).toBe(false);
  });

  it("amanhã aparece mesmo vazio; futuro além só com programação", () => {
    const items = visibleDayNavItems(today, {
      "2026-12-28": 10,
      "2026-12-29": 20,
      "2026-12-30": 0,
      "2027-01-02": 5,
    });
    expect(items.map((i) => i.date)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2027-01-02",
    ]);
  });

  it("títulos por deslocamento", () => {
    expect(agendaTitleFor(0, "terça-feira")).toBe("AGENDA DE HOJE");
    expect(agendaTitleFor(1, "quarta-feira")).toBe("AGENDA DE AMANHÃ");
    expect(agendaTitleFor(-1, "segunda-feira")).toBe("AGENDA DE ONTEM");
    expect(agendaTitleFor(3, "sexta-feira")).toBe("AGENDA DE SEXTA-FEIRA");
  });
});
