import { describe, it, expect } from "vitest";
import { extractBucketPath, buildBucketReport, formatBytes } from "../channelBucket";
import type { ChannelMapping } from "@/hooks/useChannelMappings";

const mapping = (over: Partial<ChannelMapping> = {}): ChannelMapping => ({
  id: "m1",
  name: "ESPN",
  name_normalized: "espn",
  logo_key: "none",
  short: null,
  active: true,
  custom_logo_url: null,
  ...over,
});

describe("extractBucketPath", () => {
  it("extrai o caminho da URL pública (com cache-bust)", () => {
    expect(
      extractBucketPath(
        "https://xyz.supabase.co/storage/v1/object/public/channel-logos/espn-123.png?v=9",
      ),
    ).toBe("espn-123.png");
  });
  it("URL de fora do bucket não referencia arquivo", () => {
    expect(extractBucketPath("https://cdn.exemplo/logo.png")).toBeNull();
    expect(extractBucketPath(null)).toBeNull();
    expect(extractBucketPath(undefined)).toBeNull();
  });
});

describe("buildBucketReport (somente leitura)", () => {
  it("lista não referenciados maiores primeiro, com totais", () => {
    const report = buildBucketReport(
      [
        { path: "espn-2.png", size: 1000, updatedAt: "2026-12-01" },
        { path: "espn-1.png", size: 5000, updatedAt: "2026-11-01" },
        { path: "globo-1.png", size: 2000, updatedAt: "2026-12-02" },
        { path: "solto.svg", size: null, updatedAt: null },
      ],
      [
        mapping({
          custom_logo_url:
            "https://xyz.supabase.co/storage/v1/object/public/channel-logos/espn-2.png",
        }),
        mapping({ id: "m2", name: "Globo", name_normalized: "globo", logo_key: "globo" }),
      ],
    );
    expect(report.totalFiles).toBe(4);
    expect(report.referencedFiles).toBe(1);
    expect(report.unreferenced.map((f) => f.path)).toEqual([
      "espn-1.png",
      "globo-1.png",
      "solto.svg",
    ]);
    expect(report.unreferencedSize).toBe(7000);
    expect(report.totalSize).toBe(8000);
  });
});

describe("formatBytes", () => {
  it("formata B/KB/MB", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2,0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3,00 MB");
    expect(formatBytes(null)).toBe("—");
  });
});
