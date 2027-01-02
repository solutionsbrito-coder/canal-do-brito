import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Smartphone, Monitor } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, type Banner, type BannerCategory } from "@/hooks/useBanners";
import { isBannerVisibleNow, selectHomeCampaignBanners } from "@/lib/bannerCampaign";
import { CampaignBannerView } from "@/components/public/HomeCampaignBanner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: BannerCategory;
  banners: Banner[] | undefined;
}

/**
 * Prévia fiel: usa o MESMO componente da home (CampaignBannerView),
 * então proporção, corte e título são os que o público vê. Só a
 * categoria Capa tem espaço público; nas demais a prévia avisa que o
 * banner fica guardado, sem exibição — nada de prévia mentindo.
 */
export const BannerPreviewModal = ({ open, onOpenChange, category, banners }: Props) => {
  const [device, setDevice] = useState<"mobile" | "desktop">("mobile");
  const isCover = category === "cover";
  const visible = isCover
    ? selectHomeCampaignBanners(banners)
    : (banners || []).filter((b) => isBannerVisibleNow(b));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pré-visualização — {CATEGORY_LABELS[category]}</DialogTitle>
          <DialogDescription>
            {isCover
              ? `É assim que aparece na home agora (${visible.length} banner${visible.length !== 1 ? "s" : ""} ativo${visible.length !== 1 ? "s" : ""} e dentro do período).`
              : "Esta categoria não aparece no site — só a Capa tem espaço público (home). A prévia mostra como o banner ficaria se fosse Capa."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-1.5">
          <Button size="sm" variant={device === "mobile" ? "default" : "ghost"} className="min-h-[44px] gap-1.5"
            onClick={() => setDevice("mobile")}>
            <Smartphone className="h-3.5 w-3.5" />Mobile
          </Button>
          <Button size="sm" variant={device === "desktop" ? "default" : "ghost"} className="min-h-[44px] gap-1.5"
            onClick={() => setDevice("desktop")}>
            <Monitor className="h-3.5 w-3.5" />Desktop
          </Button>
        </div>

        <div className="bg-[#07080a] rounded-xl p-4 max-h-[60vh] overflow-auto">
          {visible.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              {isCover
                ? "Nenhum banner Capa ativo no período — a home fica como está, sem espaço de campanha."
                : "Nenhum banner ativo nesta categoria."}
            </div>
          ) : (
            <div className={device === "mobile" ? "mx-auto w-full max-w-[390px] space-y-3" : "w-full space-y-3"}>
              {visible.map((banner, i) => (
                <CampaignBannerView key={banner.id} banner={banner} position={i} preview />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
