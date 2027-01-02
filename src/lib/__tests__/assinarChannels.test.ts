import { describe, it, expect } from "vitest";
import {
  parseAssinarChannels,
  resolveAssinarChannel,
  domainFaviconUrl,
  enrichTilesWithResolver,
  filterAssinarTiles,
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

describe("vitrine viva (lote 3): resolver como fonte única de logo + busca", () => {
  const mapping = (name: string, extra: Record<string, unknown> = {}) =>
    ({
      id: name,
      name,
      name_normalized: name.toLowerCase().replace(/[^a-z0-9]/g, ""),
      logo_key: "none",
      short: null,
      active: true,
      ...extra,
    }) as never;

  it("logo do mapping (upload) vence a fonte antiga; antiga vira fallback", () => {
    const tiles = [{ name: "Gazeta", logo: "/channels/gazeta.svg", fallbackLogo: "" }];
    const mappings = new Map([
      ["gazeta", mapping("Gazeta", { custom_logo_url: "https://bucket/gazeta.png" })],
    ]);
    const [tile] = enrichTilesWithResolver(tiles, mappings);
    expect(tile.logo).toBe("https://bucket/gazeta.png");
    expect(tile.fallbackLogo).toBe("/channels/gazeta.svg");
    expect(tile.name).toBe("Gazeta");
  });

  it("logo da biblioteca (logo_key) resolve pelo registry", () => {
    const tiles = [{ name: "ESPN", logo: "/channels/espn.svg", fallbackLogo: "" }];
    const mappings = new Map([["espn", mapping("ESPN", { logo_key: "espn" })]]);
    const [tile] = enrichTilesWithResolver(tiles, mappings);
    expect(tile.logo).not.toBe("/channels/espn.svg");
    expect(tile.logo).toBeTruthy();
    expect(tile.fallbackLogo).toBe("/channels/espn.svg");
  });

  it("sem mapping ou sem logo no mapping, tile fica como estava (fallback neutro preservado)", () => {
    const tiles = [
      { name: "Canal Novo", logo: "", fallbackLogo: "" },
      { name: "ESPN", logo: "/channels/espn.svg", fallbackLogo: "" },
    ];
    const mappings = new Map([["espn", mapping("ESPN")]]);
    expect(enrichTilesWithResolver(tiles, mappings)).toEqual(tiles);
    expect(enrichTilesWithResolver(tiles, undefined)).toEqual(tiles);
    expect(enrichTilesWithResolver(tiles, new Map())).toEqual(tiles);
  });

  it("busca sem acento/caixa e vazia devolve tudo", () => {
    const tiles = [{ name: "CazéTV" }, { name: "HBO Max" }, { name: "SporTV" }];
    expect(filterAssinarTiles(tiles, "caze").map((t) => t.name)).toEqual(["CazéTV"]);
    expect(filterAssinarTiles(tiles, "HBO").map((t) => t.name)).toEqual(["HBO Max"]);
    expect(filterAssinarTiles(tiles, "")).toHaveLength(3);
    expect(filterAssinarTiles(tiles, "xyz")).toHaveLength(0);
  });
});
