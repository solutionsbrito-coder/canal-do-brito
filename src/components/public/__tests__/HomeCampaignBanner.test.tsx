import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CampaignBannerView, HomeCampaignBanner } from "../HomeCampaignBanner";
import type { Banner } from "@/hooks/useBanners";
import { selectHomeCampaignBanners } from "@/lib/bannerCampaign";
import { track } from "@/lib/analytics";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

const base: Banner = {
  id: "b1",
  image_url: "https://example.com/campanha.jpg",
  link_url: null,
  title: "Teste grátis de 3 horas",
  category: "cover",
  active: true,
  sort_order: 1,
  expires_at: null,
  publish_at: null,
  created_at: "2027-01-02T00:00:00Z",
};

const renderView = (banner: Banner, preview = false) =>
  render(
    <MemoryRouter>
      <CampaignBannerView banner={banner} position={0} preview={preview} />
    </MemoryRouter>,
  );

beforeEach(() => vi.mocked(track).mockClear());

describe("selectHomeCampaignBanners", () => {
  const now = Date.parse("2027-01-02T15:00:00Z");
  it("só Capa ativa e dentro do período, na ordem do admin", () => {
    const banners: Banner[] = [
      { ...base, id: "segundo", sort_order: 2 },
      { ...base, id: "primeiro", sort_order: 1 },
      { ...base, id: "futebol", category: "football", sort_order: 0 },
      { ...base, id: "off", active: false, sort_order: 0 },
      { ...base, id: "futuro", publish_at: "2027-01-03T00:00:00Z", sort_order: 0 },
      { ...base, id: "expirado", expires_at: "2027-01-02T14:00:00Z", sort_order: 0 },
      { ...base, id: "no-periodo", publish_at: "2027-01-02T14:00:00Z", expires_at: "2027-01-02T16:00:00Z", sort_order: 3 },
    ];
    expect(selectHomeCampaignBanners(banners, now).map((b) => b.id)).toEqual([
      "primeiro",
      "segundo",
      "no-periodo",
    ]);
  });

  it("sem banners, lista vazia (home intacta)", () => {
    expect(selectHomeCampaignBanners(undefined, now)).toEqual([]);
    expect(selectHomeCampaignBanners([], now)).toEqual([]);
  });
});

describe("HomeCampaignBanner", () => {
  it("sem banner válido não renderiza nada", () => {
    const { container } = render(
      <MemoryRouter>
        <HomeCampaignBanner banners={[]} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CampaignBannerView", () => {
  it("destino padrão /assinar e clique medido com origem", () => {
    renderView(base);
    const link = screen.getByRole("link", { name: "Teste grátis de 3 horas" });
    expect(link).toHaveAttribute("href", "/assinar");
    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith("banner_click", {
      surface: "home",
      banner_id: "b1",
      category: "cover",
      position: 0,
      destination: "/assinar",
      external: false,
    });
  });

  it("link externo https abre em nova aba com rel seguro", () => {
    renderView({ ...base, link_url: "https://wa.me/5511940759046" });
    const link = screen.getByRole("link", { name: "Teste grátis de 3 horas" });
    expect(link).toHaveAttribute("href", "https://wa.me/5511940759046");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("link perigoso gravado nunca renderiza: cai no padrão", () => {
    renderView({ ...base, link_url: "javascript:alert(1)" });
    expect(screen.getByRole("link", { name: "Teste grátis de 3 horas" })).toHaveAttribute(
      "href",
      "/assinar",
    );
  });

  it("prévia do admin: mesmo visual, sem navegação nem medição", () => {
    renderView(base, true);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByAltText("Teste grátis de 3 horas")).toBeInTheDocument();
    expect(track).not.toHaveBeenCalled();
  });

  it("imagem com lazy e alt do título", () => {
    renderView(base);
    const img = screen.getByAltText("Teste grátis de 3 horas");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("src", "https://example.com/campanha.jpg");
  });
});
