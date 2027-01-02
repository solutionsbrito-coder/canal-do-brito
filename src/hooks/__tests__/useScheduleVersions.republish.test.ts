import { describe, it, expect, vi, beforeEach } from "vitest";

// E3 — republicar atômico: o front faz UMA chamada RPC por data
// (republish_schedule_day), sem fallback para delete+insert. Erro na
// RPC = dia intacto; falha numa data posterior reporta as já feitas.
const rpcMock = vi.hoisted(() => vi.fn());
const fromMock = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: rpcMock, from: fromMock },
}));

import {
  republishScheduleDays,
  RepublishError,
  type RepublishGamePayload,
} from "../useScheduleVersions";

const game = (date: string, home: string): RepublishGamePayload => ({
  date,
  game_time: "19:00",
  home_team: home,
  away_team: "Visitante",
  competition: "Brasileirão",
  channels: ["Globo"],
  sport_type: "football",
  active: true,
  is_womens: false,
  publish_at: null,
});

const ok = (date: string, prior: number, inserted: number, skipped = 0) => ({
  data: {
    version_id: `v-${date}`,
    date,
    prior_count: prior,
    inserted,
    skipped_duplicates: skipped,
  },
  error: null,
});

beforeEach(() => {
  rpcMock.mockReset();
  fromMock.mockReset();
});

describe("republishScheduleDays (E3)", () => {
  it("uma data: uma chamada RPC com payload da data e contagens do retorno", async () => {
    rpcMock.mockResolvedValue(ok("2027-01-03", 37, 35, 2));

    const summary = await republishScheduleDays([
      game("2027-01-03", "Flamengo"),
      game("2027-01-03", "Palmeiras"),
    ]);

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("republish_schedule_day", {
      _date: "2027-01-03",
      _games: [
        expect.objectContaining({ home_team: "Flamengo", date: "2027-01-03" }),
        expect.objectContaining({ home_team: "Palmeiras", date: "2027-01-03" }),
      ],
    });
    expect(fromMock).not.toHaveBeenCalled(); // sem delete/insert no front
    expect(summary).toMatchObject({
      dates: ["2027-01-03"],
      priorCount: 37,
      inserted: 35,
      skippedDuplicates: 2,
    });
  });

  it("multi-data: agrupa por data, chama em sequência e soma as contagens", async () => {
    rpcMock
      .mockResolvedValueOnce(ok("2027-01-03", 10, 9, 1))
      .mockResolvedValueOnce(ok("2027-01-04", 5, 5, 0));

    const summary = await republishScheduleDays([
      game("2027-01-03", "A"),
      game("2027-01-04", "B"),
      game("2027-01-03", "C"),
    ]);

    expect(rpcMock).toHaveBeenCalledTimes(2);
    expect(rpcMock.mock.calls[0][1]._date).toBe("2027-01-03");
    expect(rpcMock.mock.calls[0][1]._games).toHaveLength(2);
    expect(rpcMock.mock.calls[1][1]._date).toBe("2027-01-04");
    expect(rpcMock.mock.calls[1][1]._games).toHaveLength(1);
    expect(summary).toMatchObject({
      dates: ["2027-01-03", "2027-01-04"],
      priorCount: 15,
      inserted: 14,
      skippedDuplicates: 1,
    });
  });

  it("erro na primeira data: RepublishError sem datas concluídas e sem fallback", async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: "not authorized", code: "42501" },
    });

    const promise = republishScheduleDays([game("2027-01-03", "A")]);

    await expect(promise).rejects.toBeInstanceOf(RepublishError);
    await expect(promise).rejects.toMatchObject({
      failedDate: "2027-01-03",
      completedDates: [],
      code: "42501",
    });
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("falha na segunda data: reporta a primeira como concluída", async () => {
    rpcMock
      .mockResolvedValueOnce(ok("2027-01-03", 10, 10))
      .mockResolvedValueOnce({
        data: null,
        error: { message: "duplicate key value violates unique constraint", code: "23505" },
      });

    const promise = republishScheduleDays([
      game("2027-01-03", "A"),
      game("2027-01-04", "B"),
    ]);

    await expect(promise).rejects.toMatchObject({
      failedDate: "2027-01-04",
      completedDates: ["2027-01-03"],
      code: "23505",
    });
    expect(rpcMock).toHaveBeenCalledTimes(2);
    expect(fromMock).not.toHaveBeenCalled();
  });
});
