import { useState } from "react";
import { Link } from "react-router-dom";
import { ImageOff } from "lucide-react";
import type { Banner } from "@/hooks/useBanners";
import { isExternalBannerLink, resolveBannerLink } from "@/lib/bannerLink";
import { track } from "@/lib/analytics";

/**
 * Banner de campanha da home (categoria "Capa" do admin).
 *
 * O mesmo componente renderiza no público e na prévia do admin
 * (`preview` só desliga a medição e a navegação), para a prévia não
 * mentir: proporção, corte e título são idênticos nos dois lugares.
 * A imagem usa object-contain numa moldura de proporção fixa — texto
 * da arte nunca é cortado e a altura é reservada antes de carregar
 * (sem salto de layout).
 */
export const CampaignBannerView = ({
  banner,
  position = 0,
  preview = false,
}: {
  banner: Pick<Banner, "id" | "image_url" | "title" | "link_url" | "category">;
  position?: number;
  preview?: boolean;
}) => {
  const [imgErr, setImgErr] = useState(false);
  const href = resolveBannerLink(banner.link_url);
  const external = isExternalBannerLink(href);
  const label = banner.title?.trim() || "Campanha Canal do Brito";

  const inner = (
    <div className="relative aspect-[16/6] sm:aspect-[21/6] w-full overflow-hidden rounded-2xl border border-white/10 bg-black/60">
      {!imgErr ? (
        <img
          src={banner.image_url}
          alt={label}
          loading="lazy"
          onError={() => setImgErr(true)}
          className="absolute inset-0 h-full w-full object-contain"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-card text-muted-foreground">
          <ImageOff className="h-8 w-8 opacity-40" aria-hidden />
          <span className="text-xs font-semibold">{label}</span>
        </div>
      )}
      {banner.title?.trim() && !imgErr && (
        <>
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          <p className="absolute bottom-0 left-0 right-0 p-3 text-sm sm:text-base font-bold leading-tight text-white line-clamp-2 drop-shadow-lg">
            {banner.title}
          </p>
        </>
      )}
    </div>
  );

  const className =
    "block min-h-[44px] rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/80 focus-visible:ring-offset-2 focus-visible:ring-offset-background";

  if (preview) {
    return (
      <div className={className} aria-label={label}>
        {inner}
      </div>
    );
  }

  const onClick = () =>
    track("banner_click", {
      surface: "home",
      banner_id: banner.id,
      category: banner.category,
      position,
      destination: href,
      external,
    });

  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className={className} aria-label={label}>
      {inner}
    </a>
  ) : (
    <Link to={href} onClick={onClick} className={className} aria-label={label}>
      {inner}
    </Link>
  );
};

/**
 * Espaço de campanha da home: banners "Capa" ativos e dentro do
 * período, na ordem do admin. Sem banner válido, não renderiza nada
 * e a home fica exatamente como estava.
 */
export const HomeCampaignBanner = ({ banners }: { banners: Banner[] }) => {
  if (!banners.length) return null;
  return (
    <section aria-label="Campanha" className="mb-4">
      <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory scrollbar-none pb-1">
        {banners.map((banner, i) => (
          <div key={banner.id} className="min-w-0 shrink-0 basis-full snap-start">
            <CampaignBannerView banner={banner} position={i} />
          </div>
        ))}
      </div>
    </section>
  );
};
