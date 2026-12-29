import { describe, it, expect } from "vitest";
import { diffSettings } from "../settingsDiff";

const loaded = {
  whatsapp: "5511940759046",
  tmdb_api_key: "chave-antiga",
  site_url: "https://canaldobrito.site",
  tv_channels: JSON.stringify([{ name: "ESPN", domain: "espn.com" }], null, 2),
};
const JSON_KEYS = ["tv_channels"];

describe("diffSettings", () => {
  it("sem alterações devolve lista vazia (save é no-op)", () => {
    expect(diffSettings(loaded, { ...loaded }, JSON_KEYS)).toEqual([]);
  });

  it("devolve só o campo alterado", () => {
    const changes = diffSettings(loaded, { ...loaded, whatsapp: "5511988887777" }, JSON_KEYS);
    expect(changes).toEqual([{ key: "whatsapp", value: "5511988887777" }]);
  });

  it("vários campos alterados, na ordem do objeto atual", () => {
    const changes = diffSettings(
      loaded,
      { ...loaded, site_url: "https://exemplo.com", tmdb_api_key: "nova" },
      JSON_KEYS,
    );
    expect(changes.map((c) => c.key)).toEqual(["tmdb_api_key", "site_url"]);
  });

  it("JSON reformatado (indentação) não conta como alteração", () => {
    const reformatado = JSON.stringify([{ name: "ESPN", domain: "espn.com" }]);
    expect(diffSettings(loaded, { ...loaded, tv_channels: reformatado }, JSON_KEYS)).toEqual([]);
  });

  it("JSON com conteúdo diferente conta como alteração", () => {
    const outro = JSON.stringify([{ name: "Globo", domain: "globo.com" }], null, 2);
    expect(diffSettings(loaded, { ...loaded, tv_channels: outro }, JSON_KEYS)).toEqual([
      { key: "tv_channels", value: outro },
    ]);
  });

  it("JSON inválido no atual difere do carregado válido", () => {
    const changes = diffSettings(loaded, { ...loaded, tv_channels: "{quebrado" }, JSON_KEYS);
    expect(changes).toEqual([{ key: "tv_channels", value: "{quebrado" }]);
  });

  it("limpar um campo conta como alteração; campo ausente no carregado usa ''", () => {
    expect(diffSettings(loaded, { ...loaded, whatsapp: "" }, JSON_KEYS)).toEqual([
      { key: "whatsapp", value: "" },
    ]);
    expect(diffSettings({}, { whatsapp: "" })).toEqual([]);
    expect(diffSettings({}, { whatsapp: "5511" })).toEqual([{ key: "whatsapp", value: "5511" }]);
  });
});
