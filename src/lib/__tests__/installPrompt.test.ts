import { describe, it, expect } from "vitest";
import { shouldShowInstallPrompt, type InstallPromptState } from "../installPrompt";

const base: InstallPromptState = {
  canInstall: true,
  standalone: false,
  visits: 1,
  engaged: false,
  dismissedAt: null,
  now: 1_000_000_000_000,
};

describe("convite de instalação PWA", () => {
  it("não aparece no primeiro paint da primeira visita", () => {
    expect(shouldShowInstallPrompt(base)).toBe(false);
  });

  it("aparece após engajamento ou na segunda visita", () => {
    expect(shouldShowInstallPrompt({ ...base, engaged: true })).toBe(true);
    expect(shouldShowInstallPrompt({ ...base, visits: 2 })).toBe(true);
  });

  it("dispensar adia por 14 dias", () => {
    const day = 24 * 60 * 60_000;
    expect(
      shouldShowInstallPrompt({ ...base, engaged: true, dismissedAt: base.now - 13 * day }),
    ).toBe(false);
    expect(
      shouldShowInstallPrompt({ ...base, engaged: true, dismissedAt: base.now - 15 * day }),
    ).toBe(true);
  });

  it("não aparece já instalado nem sem suporte", () => {
    expect(shouldShowInstallPrompt({ ...base, engaged: true, standalone: true })).toBe(false);
    expect(shouldShowInstallPrompt({ ...base, engaged: true, canInstall: false })).toBe(false);
  });
});
