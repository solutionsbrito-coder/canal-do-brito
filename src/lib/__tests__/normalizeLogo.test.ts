import { describe, it, expect, vi, afterEach } from "vitest";
import { prepareSvgForRaster, normalizeLogoFile } from "../normalizeLogo";

describe("prepareSvgForRaster", () => {
  it("fixa width/height a partir do viewBox, escalando o maior lado", () => {
    const out = prepareSvgForRaster(
      `<svg viewBox="0 0 200 100"><rect width="200" height="100"/></svg>`,
    );
    expect(out).toContain('width="1024"');
    expect(out).toContain('height="512"');
    expect(out).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("substitui dimensões em % (não confiáveis) pelas do viewBox", () => {
    const out = prepareSvgForRaster(
      `<svg width="100%" height="100%" viewBox="0 0 50 50"></svg>`,
    );
    expect(out).toContain('width="1024"');
    expect(out).toContain('height="1024"');
    expect(out).not.toContain("100%");
  });

  it("sem viewBox nem dimensões, rasteriza quadrado (limite conhecido)", () => {
    const out = prepareSvgForRaster(`<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>`);
    expect(out).toContain('width="1024"');
    expect(out).toContain('height="1024"');
  });

  it("stroke-width na raiz não é confundido com width", () => {
    const out = prepareSvgForRaster(
      `<svg stroke-width="2" viewBox="0 0 10 20"></svg>`,
    );
    expect(out).toContain('stroke-width="2"');
    expect(out).toContain('width="512"');
    expect(out).toContain('height="1024"');
  });

  it("rejeita arquivo sem tag <svg>", () => {
    expect(() => prepareSvgForRaster("<html></html>")).toThrow(/SVG inválido/);
  });
});

describe("normalizeLogoFile com SVG (rasteriza, nunca devolve o SVG cru)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("SVG com script vira PNG 256×256", async () => {
    const captured: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource) => {
      captured.push(blob as Blob);
      return "blob:fake";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    class FakeImage {
      naturalWidth = 1024;
      naturalHeight = 512;
      width = 1024;
      height = 512;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", FakeImage);

    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4).fill(255),
      }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (cb: BlobCallback) => cb(new Blob(["png-bytes"], { type: "image/png" })),
    );

    const svg = new File(
      [`<svg viewBox="0 0 200 100"><script>alert(1)</script><rect width="200" height="100"/></svg>`],
      "logo.svg",
      { type: "image/svg+xml" },
    );
    const out = await normalizeLogoFile(svg, { size: 256, padding: 0.08 });

    expect(out.type).toBe("image/png");
    expect(out.name).toBe("logo.png");
    // O SVG preparado (com dimensões fixas) é o que foi desenhado como
    // imagem inerte; o arquivo de saída é só pixels PNG.
    expect(captured).toHaveLength(1);
    const preparedText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(captured[0]);
    });
    expect(preparedText).toContain('width="1024"');
    expect(ctx.drawImage).toHaveBeenCalled();
  });
});
