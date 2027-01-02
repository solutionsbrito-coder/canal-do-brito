import { describe, it, expect } from "vitest";
import { WHATSAPP_NUMBER, WHATSAPP_URL, waLink } from "../whatsapp";

// Trava do número público (02/01/2027): CTA com placeholder
// (5534999999999) manda o cliente para o número errado. O número
// certo do dono é (11) 94075-9046.
describe("whatsapp — fonte única do número público", () => {
  it("número é o do dono, nunca placeholder", () => {
    expect(WHATSAPP_NUMBER).toBe("5511940759046");
    expect(WHATSAPP_NUMBER).not.toMatch(/999999999/);
    expect(WHATSAPP_URL).toBe("https://wa.me/5511940759046");
  });

  it("waLink monta destino com mensagem codificada", () => {
    const url = waLink("Olá! Quero o teste grátis de 3 horas");
    expect(url.startsWith("https://wa.me/5511940759046?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain(
      "Olá! Quero o teste grátis de 3 horas",
    );
    expect(url).not.toContain("999999999");
  });
});
