import { describe, it, expect } from "vitest";
import {
  parseAssinarChannels,
  resolveAssinarChannel,
  domainFaviconUrl,
} from "../assinarChannels";

const defaults = [
  { name: "ESPN", logo: "/built/espn.png" },
  { name: "CazéTV", logo: "/built/cazetv.png" },
  { name: "Globo", logo: "/built/globo.png" },
];
const FALLBACK = ""; // tile neutro, nunca logo de outra marca

describe("resolveAssinarChannel (contrato do admin)", () => {
  it("usa o localLogo salvo pelo admin (antes era ignorado)", () => {
    const tile = resolveAssinarChannel(
      { name: "Canal Novo", domain: "canalnovo.com", localLogo: "/channels/novo.svg" },
      defaults,
      FALLBACK,
    );
    expect(tile).toEqual({
      name: "Canal Novo",
      logo: "/channels/novo.svg",
      fallbackLogo: FALLBACK,
    });
  });

  it("localLogo vence o default de mesmo nome (edição do admin tem efeito)", () => {
    const tile = resolveAssinarChannel(
      { name: "ESPN", localLogo: "/channels/espn-custom.svg" },
      defaults,
      FALLBACK,
    );
    expect(tile?.logo).toBe("/channels/espn-custom.svg");
    // Se o caminho falhar (404), o fallback é a arte embutida do canal.
    expect(tile?.fallbackLogo).toBe("/built/espn.png");
  });

  it("formato antigo com logo continua funcionando", () => {
    const tile = resolveAssinarChannel(
      { name: "ESPN", logo: "https://cdn.exemplo/espn.png" },
      defaults,
      FALLBACK,
    );
    expect(tile?.logo).toBe("https://cdn.exemplo/espn.png");
  });

  it("sem localLogo, casa o default por nome normalizado (acento/caixa)", () => {
    const tile = resolveAssinarChannel({ name: "cazetv" }, defaults, FALLBACK);
    expect(tile?.logo).toBe("/built/cazetv.png");
  });

  it("sem logo e sem default, busca o favicon pelo domain", () => {
    const tile = resolveAssinarChannel(
      { name: "Desconhecido", domain: "https://desconhecido.tv/ao-vivo" },
      defaults,
      FALLBACK,
    );
    expect(tile?.logo).toBe(domainFaviconUrl("desconhecido.tv"));
  });

  it("sem nada, fica sem logo (tile neutro, nunca outra marca)", () => {
    const tile = resolveAssinarChannel({ name: "Desconhecido" }, defaults, FALLBACK);
    expect(tile?.logo).toBe("");
    expect(tile?.fallbackLogo).toBe("");
  });

  it("item sem nome é descartado", () => {
    expect(resolveAssinarChannel({ localLogo: "/x.svg" }, defaults, FALLBACK)).toBeNull();
  });
});

describe("parseAssinarChannels", () => {
  it("JSON do admin com os 12 canais resolve localLogo de cada um", () => {
    const raw = JSON.stringify([
      { name: "ESPN", domain: "espn.com", localLogo: "/channels/espn.svg" },
      { name: "Band", domain: "band.uol.com.br", localLogo: "/channels/band.svg" },
    ]);
    const tiles = parseAssinarChannels(raw, defaults, FALLBACK);
    expect(tiles.map((t) => t.logo)).toEqual(["/channels/espn.svg", "/channels/band.svg"]);
  });

  it("JSON inválido ou vazio mantém os defaults", () => {
    expect(parseAssinarChannels(null, defaults, FALLBACK)).toHaveLength(3);
    expect(parseAssinarChannels("{quebrado", defaults, FALLBACK)).toHaveLength(3);
    expect(parseAssinarChannels("[]", defaults, FALLBACK)).toHaveLength(3);
  });
});
