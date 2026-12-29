import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AgoraButton, agoraButtonDirection, AGORA_BUTTON_BOTTOM } from "../AgoraButton";
import { SectionHeader } from "../SectionHeader";

describe("agoraButtonDirection", () => {
  const VH = 800;
  const OFFSET = 150; // navbar + barra de filtros

  it("seção já passou (acima da barra fixa) → up", () => {
    expect(agoraButtonDirection({ top: -600, bottom: -100 }, VH, OFFSET)).toBe("up");
    expect(agoraButtonDirection({ top: -400, bottom: OFFSET }, VH, OFFSET)).toBe("up");
  });

  it("seção abaixo da dobra → down", () => {
    expect(agoraButtonDirection({ top: VH, bottom: VH + 500 }, VH, OFFSET)).toBe("down");
    expect(agoraButtonDirection({ top: 1200, bottom: 1700 }, VH, OFFSET)).toBe("down");
  });

  it("seção visível → null (botão some)", () => {
    expect(agoraButtonDirection({ top: 200, bottom: 700 }, VH, OFFSET)).toBeNull();
    expect(agoraButtonDirection({ top: -100, bottom: 300 }, VH, OFFSET)).toBeNull();
    expect(agoraButtonDirection({ top: 700, bottom: 1200 }, VH, OFFSET)).toBeNull();
  });
});

describe("AgoraButton", () => {
  it("não renderiza sem seção alvo na página", () => {
    render(<AgoraButton enabled />);
    expect(screen.queryByRole("button", { name: /jogos ao vivo/i })).toBeNull();
  });

  it("não renderiza quando desabilitado (amanhã)", () => {
    render(
      <>
        <section data-agora-target="now" />
        <AgoraButton enabled={false} />
      </>,
    );
    expect(screen.queryByRole("button", { name: /jogos ao vivo/i })).toBeNull();
  });
});

describe("SectionHeader", () => {
  it("é sticky abaixo da barra de filtros, com fundo sólido", () => {
    const { container } = render(<SectionHeader emoji="🔴" label="Agora" count={3} hint="ao vivo" />);
    const header = container.querySelector("[data-section-header]");
    expect(header).not.toBeNull();
    expect(header!.className).toContain("sticky");
    expect(header!.className).toContain("top-[var(--agenda-sticky-offset,54px)]");
    expect(header!.className).toContain("bg-background");
    expect(header!.textContent).toContain("Agora");
    expect(header!.textContent).toContain("3 jogos");
  });
});

describe("AgoraButton (posição)", () => {
  it("fica acima da BottomNav fixa (bottom safe-area + 76px)", async () => {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    render(
      <>
        <section
          data-agora-target="now"
          ref={(el) => {
            if (el) {
              el.getBoundingClientRect = () =>
                ({ top: -600, bottom: -100 }) as DOMRect;
            }
          }}
        />
        <AgoraButton enabled />
      </>,
    );
    const button = await screen.findByRole("button", { name: /jogos ao vivo/i });
    expect(button).toBeInTheDocument();
    expect(AGORA_BUTTON_BOTTOM).toContain("76px");
  });
});
