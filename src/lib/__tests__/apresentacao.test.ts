import { describe, it, expect } from "vitest";
import {
  APRESENTACAO_CAMPAIGN,
  APRESENTACAO_CONTENT,
  buildApresentacaoLink,
  buildApresentacaoMessage,
} from "../apresentacao";

describe("apresentação do serviço (lote 4)", () => {
  it("link curto rastreado abre /s/assinar com a tag de origem", () => {
    expect(buildApresentacaoLink("https://canaldobrito.site")).toBe(
      "https://canaldobrito.site/s/assinar?c=apresentacao",
    );
    // Barra final da base não duplica.
    expect(buildApresentacaoLink("https://canaldobrito.site/")).toBe(
      "https://canaldobrito.site/s/assinar?c=apresentacao",
    );
    expect(APRESENTACAO_CONTENT).toBe("apresentacao");
    expect(APRESENTACAO_CAMPAIGN).toBe("share-assinar");
  });

  it("mensagem pronta só com fatos decididos e link no fim", () => {
    const msg = buildApresentacaoMessage("https://canaldobrito.site");
    expect(msg).toContain("TV completa em um só lugar");
    expect(msg).toContain("Teste grátis de 3 horas");
    expect(msg).toContain("R$ 35/mês, sem fidelidade");
    expect(msg).toContain("1 dispositivo");
    expect(msg.trimEnd().endsWith(
      "👉 https://canaldobrito.site/s/assinar?c=apresentacao",
    )).toBe(true);
    // Sem promessa nova: nada de contagem regressiva, multi-telas ou
    // preço riscado na apresentação.
    expect(msg).not.toMatch(/multi|sem limites|R\$ 60|contagem/i);
  });
});
