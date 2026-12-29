import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ABTemplateLab } from "../whatsapp/ABTemplateLab";

vi.mock("@/hooks/useSiteUrl", () => ({ useSiteUrl: () => "https://canaldobrito.site" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: () => ({
          in: () => ({
            gte: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
          }),
        }),
      }),
    }),
  },
}));

describe("ABTemplateLab — recolhido por padrão", () => {
  it("nasce recolhido (sem variantes) e expande ao tocar no cabeçalho", () => {
    render(<ABTemplateLab />);

    const toggle = screen.getByRole("button", { name: /Laboratório A\/B de Textos/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("VARIANTE A")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByText("VARIANTE A").length).toBeGreaterThan(0);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("VARIANTE A")).not.toBeInTheDocument();
  });
});
