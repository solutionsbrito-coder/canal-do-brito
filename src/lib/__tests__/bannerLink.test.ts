import { describe, it, expect } from "vitest";
import {
  DEFAULT_BANNER_LINK,
  isExternalBannerLink,
  resolveBannerLink,
  validateBannerLink,
} from "../bannerLink";

describe("validateBannerLink", () => {
  it("vazio cai no padrão /assinar", () => {
    expect(validateBannerLink("")).toEqual({ ok: true, normalized: DEFAULT_BANNER_LINK });
    expect(validateBannerLink("   ")).toEqual({ ok: true, normalized: DEFAULT_BANNER_LINK });
  });

  it("aceita rota interna e https", () => {
    expect(validateBannerLink("/assinar")).toEqual({ ok: true, normalized: "/assinar" });
    expect(validateBannerLink("/assinar?c=banner-home")).toEqual({
      ok: true,
      normalized: "/assinar?c=banner-home",
    });
    expect(validateBannerLink("/")).toEqual({ ok: true, normalized: "/" });
    const wa = validateBannerLink("https://wa.me/5511940759046?text=oi");
    expect(wa.ok).toBe(true);
  });

  it("recusa esquemas perigosos e disfarces", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,<script>1</script>",
      "http://exemplo.com",
      "//exemplo.com/assinar",
      "java\tscript:alert(1)",
      "/\\exemplo.com",
      "assinar",
      "www.exemplo.com",
    ]) {
      expect(validateBannerLink(bad).ok, bad).toBe(false);
    }
  });
});

describe("resolveBannerLink", () => {
  it("inválido/ausente nunca renderiza: cai no padrão", () => {
    expect(resolveBannerLink(null)).toBe(DEFAULT_BANNER_LINK);
    expect(resolveBannerLink(undefined)).toBe(DEFAULT_BANNER_LINK);
    expect(resolveBannerLink("javascript:alert(1)")).toBe(DEFAULT_BANNER_LINK);
    expect(resolveBannerLink("//evil.example")).toBe(DEFAULT_BANNER_LINK);
  });

  it("válido é preservado e externo é detectado", () => {
    expect(resolveBannerLink("/filmes-e-series")).toBe("/filmes-e-series");
    expect(isExternalBannerLink("https://wa.me/5511940759046")).toBe(true);
    expect(isExternalBannerLink("/assinar")).toBe(false);
  });
});
