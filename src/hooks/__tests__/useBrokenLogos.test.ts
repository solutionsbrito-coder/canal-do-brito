import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import {
  classifyLogoCheck,
  mappingLogoBroken,
  useBrokenLogos,
} from "../useBrokenLogos";

describe("classifyLogoCheck (regra conservadora)", () => {
  it("falha definitiva de carregamento = quebrada", () => {
    expect(classifyLogoCheck("error")).toBe("broken");
  });
  it("carregou = ok", () => {
    expect(classifyLogoCheck("load")).toBe("ok");
  });
  it("timeout NUNCA marca como quebrada", () => {
    expect(classifyLogoCheck("timeout")).toBe("unknown");
  });
});

describe("mappingLogoBroken", () => {
  const broken = new Set(["https://cdn.exemplo/morta.png"]);
  it("detecta pela URL personalizada", () => {
    expect(mappingLogoBroken({ custom_logo_url: "https://cdn.exemplo/morta.png" }, broken)).toBe(true);
    expect(mappingLogoBroken({ custom_logo_url: "https://cdn.exemplo/viva.png" }, broken)).toBe(false);
    expect(mappingLogoBroken({ custom_logo_url: null }, broken)).toBe(false);
    expect(mappingLogoBroken(undefined, broken)).toBe(false);
  });
});

describe("useBrokenLogos", () => {
  const RealImage = window.Image;
  afterEach(() => {
    window.Image = RealImage;
    vi.useRealTimers();
  });

  it("marca só a URL que falhou; a que carregou fica ok", async () => {
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(url: string) {
        queueMicrotask(() => {
          if (url.includes("morta")) this.onerror?.();
          else this.onload?.();
        });
      }
    }
    window.Image = FakeImage as any;

    const { result } = renderHook(() =>
      useBrokenLogos([
        "https://cdn.exemplo/morta.png",
        "https://cdn.exemplo/viva.png",
        null,
      ]),
    );
    await waitFor(() => expect(result.current.checking).toBe(false));
    expect(result.current.brokenUrls).toEqual(new Set(["https://cdn.exemplo/morta.png"]));
  });

  it("timeout não entra no conjunto de quebradas", async () => {
    vi.useFakeTimers();
    class HangingImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_url: string) {
        /* nunca responde */
      }
    }
    window.Image = HangingImage as any;

    const { result } = renderHook(() =>
      useBrokenLogos(["https://cdn.exemplo/lenta.png"]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000);
    });
    expect(result.current.checking).toBe(false);
    expect(result.current.brokenUrls.size).toBe(0);
  });
});
