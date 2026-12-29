import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useDiscoveredChannels,
  countDiscoveredChannels,
  buildDiscoveredChannels,
} from "../useDiscoveredChannels";

const dailyRows = vi.hoisted(() => ({
  data: [] as Array<{ channels: string[] | null; date?: string }>,
  mappings: new Map() as Map<string, any>,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (_table: string) => ({
      select: () => ({
        gte: () => ({
          limit: () => Promise.resolve({ data: dailyRows.data, error: null }),
        }),
      }),
    }),
  },
}));

vi.mock("../useChannelMappings", () => ({
  useChannelMappings: () => ({ data: dailyRows.mappings }),
  CHANNEL_MAPPINGS_QK: ["channel_logo_mappings"] as const,
}));

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return React.createElement(QueryClientProvider, { client: qc }, children);
};

describe("useDiscoveredChannels", () => {
  beforeEach(() => {
    dailyRows.data = [];
    dailyRows.mappings = new Map();
  });

  it("returns empty when no channels are present", async () => {
    const { result } = renderHook(() => useDiscoveredChannels(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.all).toEqual([]);
    expect(result.current.orphans).toEqual([]);
  });

  it("groups by normalized name and counts occurrences", async () => {
    dailyRows.data = [
      { channels: ["BandSports", "ESPN"] },
      { channels: ["BandSports HD"] },
      { channels: ["bandsports"] },
      { channels: null },
    ];
    const { result } = renderHook(() => useDiscoveredChannels(), { wrapper });
    await waitFor(() => expect(result.current.all.length).toBeGreaterThan(0));
    const espn = result.current.all.find((c) => c.name.toLowerCase() === "espn");
    expect(espn?.count).toBe(1);
    // Pelo resolver público, "BandSports HD" é o mesmo canal: as três
    // grafias somam num item só (antes o HD virava órfão falso).
    const band = result.current.all.filter((c) => c.name.toLowerCase().includes("band"));
    expect(band).toHaveLength(1);
    expect(band[0].count).toBe(3);
    expect(band[0].isOrphan).toBe(false);
  });

  it("flags unknown custom channel as orphan and built-in as not orphan", async () => {
    dailyRows.data = [{ channels: ["ESPN", "Canal Inventado XYZ"] }];
    const { result } = renderHook(() => useDiscoveredChannels(), { wrapper });
    await waitFor(() => expect(result.current.all.length).toBe(2));
    const espn = result.current.all.find((c) => c.name === "ESPN");
    const inv = result.current.all.find((c) => c.name === "Canal Inventado XYZ");
    expect(espn?.isOrphan).toBe(false);
    expect(espn?.isBuiltin).toBe(true);
    expect(inv?.isOrphan).toBe(true);
    expect(result.current.orphans).toContainEqual(expect.objectContaining({ name: "Canal Inventado XYZ" }));
  });
});

describe("countDiscoveredChannels (contagens por período)", () => {
  it("separa hoje / 7d / janela total da mesma consulta", () => {
    const counts = countDiscoveredChannels(
      [
        { channels: ["ESPN"], date: "2026-12-29" }, // hoje
        { channels: ["ESPN"], date: "2026-12-25" }, // dentro de 7d
        { channels: ["ESPN"], date: "2026-12-01" }, // só na janela de 90d
        { channels: ["ESPN"], date: "2026-12-30" }, // futuro: só total
      ],
      "2026-12-29",
    );
    const espn = counts.get("espn");
    expect(espn?.count).toBe(4);
    expect(espn?.countToday).toBe(1);
    expect(espn?.count7d).toBe(2);
  });
});

describe("descoberta pelo resolver público (sem órfão falso) + cobertura ponderada", () => {
  it("variante HD, alias, canônico e YouTube+canal resolvem como no site", () => {
    const espn2 = {
      id: "1", name: "ESPN 2", name_normalized: "espn2", logo_key: "espn",
      short: null, active: true, custom_logo_url: null,
    };
    const premiere = {
      id: "2", name: "Premiere", name_normalized: "premiere", logo_key: "premiere",
      short: null, active: true, custom_logo_url: null,
    };
    const canalX = {
      id: "3", name: "Canal X", name_normalized: "canalx", logo_key: "none",
      short: null, active: true, custom_logo_url: null,
    };
    const mappings = new Map<string, any>([
      ["espn2", espn2],
      ["premiere", premiere],
      ["pfc", premiere], // alias cadastrado
      ["canalx", canalX],
    ]);
    const rows = [
      ...Array.from({ length: 3 }, () => ({ channels: ["ESPN 2 HD"], date: "2026-12-29" })),
      ...Array.from({ length: 2 }, () => ({ channels: ["ESPN2"], date: "2026-12-29" })),
      ...Array.from({ length: 4 }, () => ({ channels: ["PFC"], date: "2026-12-29" })),
      { channels: ["YouTube CazéTV"], date: "2026-12-29" },
      ...Array.from({ length: 2 }, () => ({ channels: ["SporTV 2"], date: "2026-12-29" })),
      { channels: ["Canal X"], date: "2026-12-29" }, // mapeado "sem logo"
      { channels: ["Canal Inventado XYZ"], date: "2026-12-29" },
    ];
    const summary = buildDiscoveredChannels(
      countDiscoveredChannels(rows, "2026-12-29"),
      mappings,
    );

    // Só órfão de verdade: sem logo no site público.
    expect(summary.orphans.map((o) => o.name).sort()).toEqual([
      "Canal Inventado XYZ",
      "Canal X",
    ]);
    expect(summary.orphans.find((o) => o.name === "Canal X")?.orphanReason).toBe("logo-none");

    const espn = summary.all.find((c) => c.normalized === "espn2");
    expect(espn?.name).toBe("ESPN 2");
    expect(espn?.count).toBe(5);
    expect(espn?.variants).toEqual(expect.arrayContaining(["ESPN 2 HD", "ESPN2"]));

    // 6 canais resolvidos, 2 órfãos; 14 aparições, 12 com logo.
    expect(summary.all).toHaveLength(6);
    expect(summary.coverage).toBe(67);
    expect(summary.totalGames).toBe(14);
    expect(summary.coveredGames).toBe(12);
    expect(summary.weightedCoverage).toBe(86);
  });
});

describe("useDiscoveredChannels com logo quebrada", () => {
  it("logo personalizada quebrada vira órfão e sai da cobertura", async () => {
    dailyRows.data = [{ channels: ["Canal X", "ESPN"] }];
    dailyRows.mappings = new Map([
      [
        "canalx",
        {
          id: "1",
          name: "Canal X",
          name_normalized: "canalx",
          logo_key: "none",
          short: null,
          active: true,
          custom_logo_url: "https://cdn.exemplo/morta.png",
        },
      ],
    ]);
    const { result } = renderHook(
      () => useDiscoveredChannels(90, new Set(["https://cdn.exemplo/morta.png"])),
      { wrapper },
    );
    await waitFor(() => expect(result.current.all.length).toBe(2));
    const x = result.current.all.find((c) => c.name === "Canal X");
    expect(x?.isOrphan).toBe(true);
    expect(x?.orphanReason).toBe("logo-broken");
    expect(result.current.coverage).toBe(50);
  });
});
