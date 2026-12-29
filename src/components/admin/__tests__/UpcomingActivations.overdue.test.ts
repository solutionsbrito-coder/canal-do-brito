import { describe, it, expect } from "vitest";
import {
  classifyScheduled,
  formatOverdueDuration,
  ACTIVATION_GRACE_MS,
} from "../UpcomingActivations";

const NOW = new Date("2026-12-29T15:00:00.000Z").getTime();
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const MIN = 60_000;

describe("classifyScheduled", () => {
  it("publish_at no futuro é próximo; no passado e ainda inativo é vencido (não some)", () => {
    const { upcoming, overdue } = classifyScheduled(
      [
        { id: "futuro", publish_at: at(60 * MIN) },
        { id: "vencido", publish_at: at(-30 * MIN) },
      ],
      NOW,
    );
    expect(upcoming.map((i) => i.id)).toEqual(["futuro"]);
    expect(overdue.map((o) => o.item.id)).toEqual(["vencido"]);
    expect(overdue[0].overdueMs).toBe(30 * MIN);
  });

  it("vencido dentro da margem do ciclo (15 min) aguarda; além da margem é alarme", () => {
    const { overdue } = classifyScheduled(
      [
        { id: "recente", publish_at: at(-5 * MIN) },
        { id: "no-limite", publish_at: at(-ACTIVATION_GRACE_MS) },
        { id: "estourado", publish_at: at(-ACTIVATION_GRACE_MS - 1) },
        { id: "antigo", publish_at: at(-3 * 24 * 60 * MIN) },
      ],
      NOW,
    );
    const byId = Object.fromEntries(overdue.map((o) => [o.item.id, o.beyondGrace]));
    expect(byId["recente"]).toBe(false);
    expect(byId["no-limite"]).toBe(false);
    expect(byId["estourado"]).toBe(true);
    expect(byId["antigo"]).toBe(true);
  });

  it("vencidos ordenados do mais antigo para o mais recente; próximos do mais perto", () => {
    const { upcoming, overdue } = classifyScheduled(
      [
        { id: "v1", publish_at: at(-10 * MIN) },
        { id: "v2", publish_at: at(-2 * 60 * MIN) },
        { id: "p1", publish_at: at(2 * 60 * MIN) },
        { id: "p2", publish_at: at(10 * MIN) },
      ],
      NOW,
    );
    expect(overdue.map((o) => o.item.id)).toEqual(["v2", "v1"]);
    expect(upcoming.map((i) => i.id)).toEqual(["p2", "p1"]);
  });

  it("publish_at inválido é ignorado sem quebrar a classificação", () => {
    const { upcoming, overdue } = classifyScheduled(
      [
        { id: "lixo", publish_at: "não-é-data" },
        { id: "ok", publish_at: at(-MIN) },
      ],
      NOW,
    );
    expect(upcoming).toEqual([]);
    expect(overdue.map((o) => o.item.id)).toEqual(["ok"]);
  });

  it("sem itens, listas vazias", () => {
    expect(classifyScheduled([], NOW)).toEqual({ upcoming: [], overdue: [] });
  });
});

describe("formatOverdueDuration", () => {
  it("formata minutos, horas e dias", () => {
    expect(formatOverdueDuration(30_000)).toBe("menos de 1 min");
    expect(formatOverdueDuration(5 * MIN)).toBe("5 min");
    expect(formatOverdueDuration(59 * MIN)).toBe("59 min");
    expect(formatOverdueDuration(60 * MIN)).toBe("1 h");
    expect(formatOverdueDuration(130 * MIN)).toBe("2 h 10 min");
    expect(formatOverdueDuration(24 * 60 * MIN)).toBe("1 d");
    expect(formatOverdueDuration((3 * 24 + 4) * 60 * MIN)).toBe("3 d 4 h");
  });
});
