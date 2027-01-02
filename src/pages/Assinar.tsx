import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, Tv, Film, Trophy, Star, Smartphone, Monitor, Tablet, Laptop,
  Zap, CheckCircle2, Gift, MessageCircle, Coins, LockOpen, Users, Info,
  Download, PlayCircle, BadgeCheck, Search,
} from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useSettings } from "@/hooks/useSettings";
import {
  parseAssinarChannels,
  enrichTilesWithResolver,
  filterAssinarTiles,
  type AssinarChannelTile,
} from "@/lib/assinarChannels";
import { useChannelMappings } from "@/hooks/useChannelMappings";
import { waLink } from "@/lib/whatsapp";
import { track } from "@/lib/analytics";
import { ROUTE_META, useRouteMeta } from "@/lib/routeMeta";
import logo from "@/assets/canal_do_brito_logo.png";

// Logos das marcas exibidas na vitrine. HBO Max: logo atual (serviço
// voltou a se chamar HBO Max em 09/07/2025) — Wikimedia Commons
// "HBO Max (2025).svg" (WBD, domínio público). Demais: artes reais já
// existentes no repo (brand-logos). Auditoria Assinar 02/01/2027.
import netflixLogo      from "@/assets/brand-logos/netflix.png";
import primevideoLogo   from "@/assets/brand-logos/primevideo.png";
import disneyplusLogo   from "@/assets/brand-logos/disneyplus.png";
import hbomaxLogo       from "@/assets/brand-logos/hbomax.svg";
import paramountLogo    from "@/assets/brand-logos/paramountplus.png";
import appletvLogo      from "@/assets/brand-logos/appletv.svg";
import starzLogo        from "@/assets/brand-logos/starz.svg";
import daznLogo         from "@/assets/brand-logos/dazn.png";
import youtubeLogo      from "@/assets/brand-logos/youtube.png";
import espnLogo         from "@/assets/brand-logos/espn.png";
import sportvLogo       from "@/assets/brand-logos/sportv.png";
import globoLogo        from "@/assets/brand-logos/globo.png";
import premiereLogo     from "@/assets/brand-logos/premiere.png";
import tntsportsLogo    from "@/assets/brand-logos/tntsports.png";
import bandLogo         from "@/assets/brand-logos/band.png";
import cazetvLogo       from "@/assets/brand-logos/cazetv.png";
import recordLogo       from "@/assets/brand-logos/record.png";
import goatLogo         from "@/assets/brand-logos/goat.png";
import spaceLogo        from "@/assets/brand-logos/space.png";
import globoplayLogo    from "@/assets/brand-logos/globoplay.png";

type ChannelTileItem = AssinarChannelTile;

const tile = (name: string, logo: string): ChannelTileItem => ({
  name,
  logo,
  fallbackLogo: logo,
});

const STREAMING_APPS: ChannelTileItem[] = [
  tile("Netflix", netflixLogo),
  tile("Prime Video", primevideoLogo),
  tile("Disney+", disneyplusLogo),
  tile("HBO Max", hbomaxLogo),
  tile("Globoplay", globoplayLogo),
  tile("Paramount+", paramountLogo),
  tile("Apple TV+", appletvLogo),
  tile("Starz", starzLogo),
];

const DEFAULT_TV_CHANNELS: ChannelTileItem[] = [
  tile("ESPN", espnLogo),
  tile("SporTV", sportvLogo),
  tile("Globo", globoLogo),
  tile("Premiere", premiereLogo),
  tile("TNT Sports", tntsportsLogo),
  tile("Band", bandLogo),
  tile("CazéTV", cazetvLogo),
  tile("Record", recordLogo),
  tile("Canal GOAT", goatLogo),
  tile("Space", spaceLogo),
  tile("DAZN", daznLogo),
  tile("YouTube", youtubeLogo),
];

type ShowcaseItem = ChannelTileItem & { kind: "streaming" | "canal" };

/**
 * Logo do tile; se a informada no admin falhar (404), cai para o
 * fallback embutido. Sem logo nenhuma: tile neutro com o nome do
 * canal — nunca a logo de outra marca (auditoria Assinar, lote 1).
 */
const ChannelTileImg = ({ item }: { item: ChannelTileItem }) => {
  const [failed, setFailed] = useState(false);
  const src = failed ? item.fallbackLogo : item.logo;
  if (!src) {
    return (
      <span className="flex flex-col items-center justify-center gap-1 px-1 text-center">
        <Tv className="w-5 h-5 text-neutral-400" aria-hidden="true" />
        <span className="text-xs font-body font-bold leading-tight text-neutral-700">
          {item.name}
        </span>
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={`Logo ${item.name}`}
      loading="lazy"
      decoding="async"
      width={72}
      height={72}
      onError={() => setFailed(true)}
      className="max-w-[85%] max-h-[85%] w-auto h-auto object-contain block"
    />
  );
};

// Destino dos CTAs: fonte única em lib/whatsapp (número do dono).

const FEATURES = [
  { icon: Tv, label: "Canais ao vivo", desc: "5.000+ canais nacionais e internacionais" },
  { icon: Film, label: "Filmes & Séries", desc: "Catálogo completo atualizado diariamente" },
  { icon: Trophy, label: "Esportes", desc: "Futebol, UFC, NBA, F1 e muito mais" },
  { icon: Star, label: "Conteúdo Premium", desc: "HBO Max, Paramount+, Starz, Apple TV+" },
];

/**
 * Seletor de aparelho (lote 3): só fatos já ditos na página/FAQ e as
 * rotas de ativação que o dono já usa (Android: MAC e QR Code).
 * Nome de aplicativo e passo a passo completo NÃO são inventados —
 * falta o dono informar para detalhar (declarado no PR).
 */
const DEVICES = [
  {
    id: "smart-tv",
    icon: Monitor,
    label: "Smart TV",
    detail:
      "Você recebe o acesso e instala com o nosso suporte pelo WhatsApp. Na Smart TV, a loja de apps cobra R$ 25/ano para ativar o player — pago direto à loja, 1x ao ano.",
  },
  {
    id: "celular",
    icon: Smartphone,
    label: "Celular",
    detail:
      "Android ou iPhone. No Android temos aplicativo próprio, sem custo adicional, com ativação por MAC ou QR Code. Você recebe o acesso e instala com o nosso suporte pelo WhatsApp.",
  },
  {
    id: "tablet",
    icon: Tablet,
    label: "Tablet",
    detail:
      "Android ou iPad. No Android temos aplicativo próprio, sem custo adicional. Você recebe o acesso e instala com o nosso suporte pelo WhatsApp.",
  },
  {
    id: "tv-box",
    icon: Tv,
    label: "TV Box / Fire Stick",
    detail:
      "TV Box Android ou Fire Stick. No Android temos aplicativo próprio, sem custo adicional, com ativação por MAC ou QR Code e suporte na instalação pelo WhatsApp.",
  },
  {
    id: "pc",
    icon: Laptop,
    label: "PC / Notebook",
    detail:
      "Você recebe o acesso e instala com o nosso suporte pelo WhatsApp. No computador, a loja de apps cobra R$ 25/ano para ativar o player — pago direto à loja, 1x ao ano.",
  },
];

const STEPS = [
  {
    icon: MessageCircle,
    title: "Peça pelo WhatsApp",
    desc: "Comece pelo teste grátis de 3 horas ou assine direto. Pagamento via Pix.",
  },
  {
    icon: Download,
    title: "Receba o acesso e instale",
    desc: "Enviamos o app e o acesso para o seu aparelho, com suporte na instalação.",
  },
  {
    icon: PlayCircle,
    title: "É só assistir",
    desc: "Canais ao vivo, filmes, séries e esportes em 1 dispositivo, sem fidelidade.",
  },
];

const REFERRAL_TIERS = [
  { nth: "1ª", label: "indicação", reward: "25% OFF", icon: Coins, color: "text-amber-400" },
  { nth: "2ª", label: "indicação", reward: "50% OFF", icon: Coins, color: "text-amber-500" },
  { nth: "3ª", label: "indicação", reward: "1 MÊS GRÁTIS", icon: Gift, color: "text-primary" },
];

const FAQ_ITEMS = [
  { q: "Como funciona o serviço?", a: "Você recebe acesso a um app com canais ao vivo, filmes, séries e esportes via internet. É necessário ter internet de no mínimo 10 Mbps para uma boa experiência." },
  { q: "Em quais dispositivos posso assistir?", a: "Smart TV, celular/tablet (Android e iPhone), TV Box, Fire Stick e computador. Cada assinatura funciona em 1 dispositivo por vez." },
  { q: "Tem teste grátis?", a: "Sim! Você pode testar por 3 horas antes de assinar. É só pedir pelo WhatsApp." },
  { q: "Posso cancelar quando quiser?", a: "Sim! Sem fidelidade e sem multa. Basta solicitar o cancelamento pelo WhatsApp. Seu acesso continua até o fim do período já pago." },
  { q: "Como é feito o pagamento?", a: "Via PIX: enviamos um link para você acessar e gerar o PIX para pagamento. Após a confirmação, seu acesso é liberado rapidamente." },
  { q: "Quanto tempo leva para ativar?", a: "A ativação é realizada rapidamente dentro do horário de atendimento. Se a solicitação for feita fora do horário, será realizada no próximo dia de atendimento." },
  { q: "O que acontece se eu indicar amigos?", a: "Você ganha descontos progressivos! 25% OFF na 1ª indicação, 50% OFF na 2ª e 1 mês grátis na 3ª. Após a 3ª, o ciclo recomeça." },
];

const Assinar = () => {
  const { data: settings } = useSettings();
  const { data: channelMappings } = useChannelMappings();

  // Contrato do admin: itens { name, domain, localLogo } em tv_channels.
  // A resolução (localLogo/domain/defaults) vive em lib/assinarChannels.
  // Sem fallback de marca: canal desconhecido vira tile neutro.
  // Seleção de canais: lista do dono (tv_channels ou defaults).
  // Logos: fonte única = resolver de canais (mappings), com as fontes
  // antigas só como fallback (lote 3 — vitrine viva).
  const tvChannels = useMemo<ChannelTileItem[]>(
    () =>
      enrichTilesWithResolver(
        parseAssinarChannels(settings?.tv_channels, DEFAULT_TV_CHANNELS),
        channelMappings,
      ),
    [settings?.tv_channels, channelMappings],
  );

  const showcase = useMemo<ShowcaseItem[]>(
    () => [
      ...STREAMING_APPS.map((t) => ({ ...t, kind: "streaming" as const })),
      ...tvChannels.map((t) => ({ ...t, kind: "canal" as const })),
    ],
    [tvChannels],
  );
  const [showcaseQuery, setShowcaseQuery] = useState("");
  const [showcaseKind, setShowcaseKind] = useState<"todos" | "streaming" | "canal">("todos");
  const visibleShowcase = useMemo(
    () =>
      filterAssinarTiles(
        showcaseKind === "todos"
          ? showcase
          : showcase.filter((t) => t.kind === showcaseKind),
        showcaseQuery,
      ),
    [showcase, showcaseKind, showcaseQuery],
  );
  const [selectedDevice, setSelectedDevice] = useState(DEVICES[0].id);
  const activeDevice = DEVICES.find((d) => d.id === selectedDevice) ?? DEVICES[0];

  const pricingRef = useRef<HTMLDivElement>(null);
  const [showSticky, setShowSticky] = useState(false);

  useEffect(() => {
    if (!pricingRef.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowSticky(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(pricingRef.current);
    return () => observer.disconnect();
  }, []);

  const ctaUrl = useMemo(
    () => waLink("Olá! Quero assinar o plano Brito Solutions TV 📺"),
    [],
  );
  const testeUrl = useMemo(
    () => waLink("Olá! Quero o teste grátis de 3 horas do Brito Solutions TV 📺"),
    [],
  );

  useRouteMeta(ROUTE_META.assinar);
  const trackCta = (placement: string) =>
    track("assinar_cta_click", { placement });

  const primaryCtaClass =
    "flex items-center justify-center gap-2 bg-primary text-primary-foreground font-bold text-base px-8 py-3.5 rounded-full hover:brightness-110 transition-all shadow-lg shadow-primary/25 min-h-[52px]";
  const secondaryCtaClass =
    "flex items-center justify-center gap-2 border border-primary/50 text-primary font-bold text-base px-8 py-3.5 rounded-full hover:bg-primary/10 transition-all min-h-[52px]";

  return (
    <div className="relative flex min-h-screen flex-col bg-background overflow-x-hidden">
      {/* Ambient blobs */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-32 -right-32 w-[400px] h-[400px] rounded-full" style={{ background: "radial-gradient(circle, hsl(153 100% 50% / 0.06), transparent 70%)" }} />
        <div className="absolute -bottom-24 -left-24 w-[240px] h-[240px] rounded-full" style={{ background: "radial-gradient(circle, hsl(153 100% 50% / 0.04), transparent 70%)" }} />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full" style={{ background: "radial-gradient(circle, hsl(153 100% 50% / 0.03), transparent 70%)" }} />
      </div>
      <div className="grain-overlay" />

      {/* Header */}
      <header className="sticky top-0 z-50 bg-background/80 backdrop-blur-2xl border-b border-border/5 shadow-[0_1px_3px_hsl(0,0%,0%,0.4)]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex min-h-[44px] items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="w-5 h-5" />
            <span className="text-sm font-body">Voltar</span>
          </Link>
          <img src={logo} alt="Canal do Brito" className="h-8 sm:h-10 w-auto" />
          <a
            href={ctaUrl}
            onClick={() => trackCta("header")}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden min-h-[44px] items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:brightness-110 sm:flex"
          >
            <MessageCircle className="w-4 h-4" />
            Assinar
          </a>
          <div className="w-16 sm:hidden" />
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8 sm:px-6 lg:space-y-14 lg:py-12">

        {/* Hero: promessa + preço + CTA na primeira dobra (lote 2) */}
        <section className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
          <div className="space-y-5 text-center lg:text-left">
            <p className="text-xs font-body font-bold uppercase tracking-widest text-primary">
              Brito Solutions · TV Completa
            </p>
            <h1 className="font-display text-5xl leading-[0.95] tracking-wide text-foreground sm:text-6xl lg:text-7xl">
              TV completa e streaming{" "}
              <span className="text-primary">em um só lugar</span>
            </h1>
            <p className="mx-auto max-w-xl text-base font-body text-muted-foreground lg:mx-0 lg:text-lg">
              Canais ao vivo, filmes, séries e esportes num app só — sem
              precisar de várias contas. Teste grátis por 3 horas antes de assinar.
            </p>
            <p className="text-sm font-body text-muted-foreground">
              <span className="line-through">De R$ 60/mês</span>{" "}
              <span className="font-display text-3xl text-primary align-middle">R$ 35</span>
              <span>/mês</span>
              <span className="text-muted-foreground"> · equivale a R$ 1,17/dia</span>
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <a
                href={ctaUrl}
                onClick={() => trackCta("hero")}
                target="_blank"
                rel="noopener noreferrer"
                className={primaryCtaClass}
              >
                <MessageCircle className="w-5 h-5" />
                Assinar agora
              </a>
              <a
                href={testeUrl}
                onClick={() => trackCta("teste")}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryCtaClass}
              >
                <Gift className="w-5 h-5" />
                Pedir teste grátis
              </a>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-1 lg:justify-start">
              {[
                { icon: Users, label: "5.000+ clientes" },
                { icon: Star, label: "Avaliação 4.9" },
                { icon: LockOpen, label: "Sem fidelidade" },
              ].map(({ icon: Icon, label }) => (
                <span key={label} className="flex items-center gap-1.5 text-xs font-body text-muted-foreground">
                  <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
                  {label}
                </span>
              ))}
            </div>
          </div>

          {/* Preço / plano */}
          <section ref={pricingRef} className="glass-panel relative overflow-hidden border-primary/30 p-6 text-center sm:p-8">
            <div className="absolute inset-0 bg-gradient-to-b from-primary/5 to-transparent pointer-events-none" />
            <div className="relative space-y-4">
              <p className="text-xs uppercase tracking-widest font-bold text-primary/80 font-body">
                Plano único · TV Completa
              </p>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground line-through font-body">De R$ 60/mês</p>
                <div className="flex items-baseline justify-center gap-1">
                  <span className="font-display text-6xl text-primary">R$ 35</span>
                  <span className="text-sm text-muted-foreground font-body">/mês</span>
                </div>
                <p className="text-xs text-muted-foreground font-body">
                  Equivale a <span className="text-primary font-bold">R$ 1,17/dia</span> · menos que um café
                </p>
              </div>
              <ul className="space-y-2 text-left text-sm font-body text-foreground">
                {[
                  "Canais ao vivo + filmes e séries",
                  "Esportes: futebol, UFC, NBA, F1",
                  "Funciona em 1 dispositivo",
                  "Sem fidelidade · cancele quando quiser",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href={ctaUrl}
                onClick={() => trackCta("pricing")}
                target="_blank"
                rel="noopener noreferrer"
                className={`${primaryCtaClass} w-full`}
              >
                <MessageCircle className="w-5 h-5" />
                Assinar agora
              </a>
              <p className="text-xs font-body text-muted-foreground">
                Ou comece pelo{" "}
                <a
                  href={testeUrl}
                  onClick={() => trackCta("teste")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-primary underline-offset-2 hover:underline"
                >
                  teste grátis de 3 horas
                </a>
                .
              </p>
            </div>
          </section>
        </section>

        {/* Teste grátis (decisão do dono 02/01/2027: 3 horas) */}
        <section className="glass-panel flex flex-col items-center gap-3 border-primary/20 p-5 text-center sm:flex-row sm:text-left">
          <div className="flex-1 space-y-1">
            <p className="flex items-center justify-center gap-1.5 text-sm font-body font-bold uppercase tracking-wider text-primary sm:justify-start">
              <Gift className="w-4 h-4" /> Teste grátis de 3 horas
            </p>
            <p className="text-sm text-muted-foreground font-body">
              Peça pelo WhatsApp e assista antes de assinar — sem compromisso.
            </p>
          </div>
          <a
            href={testeUrl}
            onClick={() => trackCta("teste")}
            target="_blank"
            rel="noopener noreferrer"
            className={`${secondaryCtaClass} w-full shrink-0 sm:w-auto`}
          >
            <MessageCircle className="w-5 h-5" />
            Pedir teste grátis
          </a>
        </section>

        {/* Prova social */}
        <section className="grid grid-cols-3 gap-3">
          {[
            { val: "5.000+", label: "Clientes" },
            { val: "+10 mil", label: "Títulos" },
            { val: "4.9 ★",  label: "Avaliação" },
          ].map(({ val, label }) => (
            <div key={label} className="glass-panel p-4 text-center">
              <p className="font-display text-2xl text-primary sm:text-3xl">{val}</p>
              <p className="mt-0.5 text-xs text-muted-foreground font-body">{label}</p>
            </div>
          ))}
        </section>

        {/* Streaming & canais — vitrine de logos */}
        <section className="glass-panel space-y-4 overflow-hidden p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-destructive animate-pulse-live" />
                <h2 className="font-display text-2xl text-foreground tracking-wide">Streaming &amp; TV ao Vivo</h2>
              </div>
              <p className="mt-1 ml-4 text-sm text-muted-foreground font-body">
                Tudo em um só lugar — sem precisar de várias contas.
              </p>
            </div>
            <span className="mt-0.5 shrink-0 rounded-full bg-primary px-3 py-1 text-xs font-body font-bold text-primary-foreground">
              +10.000 títulos
            </span>
          </div>
          {/* Grade buscável (lote 3): substitui o marquee — o visitante
              procura o canal dele em vez de esperar o letreiro passar. */}
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative flex-1">
                <span className="sr-only">Buscar canal ou plataforma</span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={showcaseQuery}
                  onChange={(e) => setShowcaseQuery(e.target.value)}
                  placeholder="Buscar canal ou plataforma…"
                  className="min-h-[48px] w-full rounded-full border border-border bg-surface-2 py-3 pl-11 pr-4 text-base font-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>
              <div className="flex gap-2" role="group" aria-label="Filtrar vitrine">
                {(
                  [
                    { id: "todos", label: "Todos" },
                    { id: "streaming", label: "Streaming" },
                    { id: "canal", label: "Canais" },
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={showcaseKind === id}
                    onClick={() => setShowcaseKind(id)}
                    className={`min-h-[44px] rounded-full px-4 py-2 text-sm font-body font-bold transition-colors ${
                      showcaseKind === id
                        ? "bg-primary text-primary-foreground"
                        : "border border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {visibleShowcase.length > 0 ? (
              <ul
                className="grid grid-cols-4 gap-3 sm:grid-cols-5 lg:grid-cols-8"
                aria-label="Plataformas e canais inclusos"
              >
                {visibleShowcase.map((item) => (
                  <li
                    key={`${item.kind}-${item.name}`}
                    className="flex flex-col items-center gap-2"
                  >
                    <div className="relative flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-white shadow-[0_4px_12px_-6px_rgba(0,0,0,0.6)] sm:h-20 sm:w-20">
                      <ChannelTileImg item={item} />
                    </div>
                    <span className="w-[72px] text-center text-xs font-body font-semibold leading-tight text-muted-foreground sm:w-20">
                      {item.name}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm font-body text-muted-foreground">
                Nenhum canal ou plataforma com esse nome na vitrine.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setShowcaseQuery("");
                    setShowcaseKind("todos");
                  }}
                  className="min-h-[44px] font-bold text-primary underline-offset-2 hover:underline"
                >
                  Limpar busca
                </button>
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
            {[
              { icon: CheckCircle2, label: "Atualizado diariamente" },
              { icon: Zap,          label: "Full HD & 4K" },
              { icon: Monitor,      label: "1 dispositivo" },
            ].map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-2.5"
              >
                <Icon className="w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="text-center text-xs font-body leading-tight text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Como funciona — 3 passos */}
        <section className="space-y-4">
          <h2 className="px-1 font-display text-2xl tracking-wide text-foreground">COMO FUNCIONA</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, desc }, i) => (
              <div key={title} className="glass-panel space-y-2 p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-display text-lg text-primary-foreground">
                    {i + 1}
                  </span>
                  <Icon className="w-5 h-5 text-primary" aria-hidden="true" />
                </div>
                <p className="text-base font-bold font-body text-foreground">{title}</p>
                <p className="text-sm font-body text-muted-foreground">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* O que está incluso */}
        <section className="space-y-4">
          <h2 className="px-1 font-display text-2xl tracking-wide text-foreground">O QUE ESTÁ INCLUSO</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="glass-panel flex items-start gap-3 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-green-border bg-green-dim">
                  <Icon className="w-5 h-5 text-primary" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold font-body text-foreground">{label}</p>
                  <p className="text-xs font-body text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Aparelhos + custo total transparente */}
        <section className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            <h2 className="px-1 font-display text-2xl tracking-wide text-foreground">ASSISTA ONDE QUISER</h2>
            <p className="px-1 text-sm font-body text-muted-foreground">
              Escolha o aparelho: cada assinatura funciona em 1 dispositivo.
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Escolher aparelho">
              {DEVICES.map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selectedDevice === id}
                  onClick={() => setSelectedDevice(id)}
                  className={`flex min-h-[48px] items-center gap-2 rounded-full px-4 py-3 text-sm font-body font-semibold transition-colors ${
                    selectedDevice === id
                      ? "bg-primary text-primary-foreground"
                      : "glass-panel text-foreground hover:border-primary/40"
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
            <div className="glass-panel space-y-3 p-5" aria-live="polite">
              <p className="text-base font-bold font-body text-foreground">
                No {activeDevice.label.toLowerCase().startsWith("pc") ? "PC / Notebook" : activeDevice.label}
              </p>
              <p className="text-sm font-body text-muted-foreground">{activeDevice.detail}</p>
              <a
                href={waLink(
                  `Olá! Quero o teste grátis de 3 horas do Brito Solutions TV 📺 Meu aparelho é ${activeDevice.label}.`,
                )}
                onClick={() => trackCta("teste-aparelho")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-primary/50 px-6 py-3 text-base font-bold text-primary transition-all hover:bg-primary/10"
              >
                <Gift className="w-5 h-5" />
                Pedir teste para este aparelho
              </a>
            </div>
            <p className="flex items-start gap-2 px-1 text-sm font-body text-foreground">
              <BadgeCheck className="mt-0.5 w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
              <span>Cada assinatura funciona em <strong>somente 1 dispositivo</strong>.</span>
            </p>
          </div>

          <div className="glass-panel space-y-4 p-5">
            <div className="flex items-center gap-2">
              <Info className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
              <h3 className="text-base font-bold font-body text-foreground">Custo total, sem surpresa</h3>
            </div>
            <p className="text-sm font-body text-muted-foreground">
              A assinatura é <strong className="text-foreground">R$ 35/mês</strong>. Dependendo do
              aparelho, a loja de apps cobra uma taxa anual do player:
            </p>
            <div className="space-y-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="flex items-start gap-2 text-sm font-body text-foreground">
                <Monitor className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  <strong>Smart TV, Apple ou Computador:</strong> a loja de apps cobra{" "}
                  <strong>R$ 25/ano</strong> para ativar o player — valor pago{" "}
                  <strong className="text-primary">direto à loja</strong>, apenas 1x ao ano.
                </span>
              </p>
            </div>
            <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/10 p-3">
              <p className="flex items-start gap-2 text-sm font-body text-foreground">
                <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <strong>Android (celular, tablet ou TV Box):</strong> não precisa pagar!
                  Temos <strong className="text-primary">aplicativo próprio</strong> sem custos adicionais.
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* Indicação */}
        <section className="glass-panel space-y-4 p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Gift className="w-5 h-5 text-primary" aria-hidden="true" />
            <h2 className="font-display text-2xl tracking-wide text-foreground">VOCÊ TAMBÉM PODE GANHAR!</h2>
          </div>
          <p className="text-sm font-body text-muted-foreground">Após assinar, você recebe seu link exclusivo e ganha:</p>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {REFERRAL_TIERS.map(({ nth, label, reward, icon: Icon, color }) => (
              <div key={nth} className="rounded-xl border border-border bg-surface-2 p-4 text-center">
                <Icon className={`mx-auto mb-2 h-7 w-7 ${color}`} aria-hidden="true" />
                <p className="text-sm font-bold font-body text-foreground">{nth} {label}</p>
                <p className={`mt-1 text-sm font-bold font-body ${color}`}>{reward}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto w-full max-w-3xl space-y-4">
          <h2 className="px-1 text-center font-display text-2xl tracking-wide text-foreground">PERGUNTAS FREQUENTES</h2>
          <div className="glass-panel p-4 sm:p-5">
            <Accordion type="single" collapsible className="w-full">
              {FAQ_ITEMS.map(({ q, a }, i) => (
                <AccordionItem key={i} value={`faq-${i}`} className="border-border/30">
                  <AccordionTrigger className="min-h-[48px] py-3 text-left text-base font-body text-foreground hover:no-underline">
                    {q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm font-body text-muted-foreground">
                    {a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* CTA final — com botão (lote 1) */}
        <section className="glass-panel space-y-4 border-primary/20 p-6 text-center sm:p-8">
          <h2 className="font-display text-3xl tracking-wide text-foreground">COMECE AGORA</h2>
          <p className="mx-auto max-w-xl text-sm font-body text-muted-foreground">
            Qualidade, variedade e economia em um só lugar.
            Acesso imediato após a confirmação do pagamento.
            Ou comece pelo teste grátis de 3 horas.
          </p>
          <div className="flex flex-col justify-center gap-3 sm:flex-row">
            <a
              href={ctaUrl}
              onClick={() => trackCta("final")}
              target="_blank"
              rel="noopener noreferrer"
              className={primaryCtaClass}
            >
              <MessageCircle className="w-5 h-5" />
              Assinar agora · R$ 35/mês
            </a>
            <a
              href={testeUrl}
              onClick={() => trackCta("teste")}
              target="_blank"
              rel="noopener noreferrer"
              className={secondaryCtaClass}
            >
              <Gift className="w-5 h-5" />
              Pedir teste grátis
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-1">
            {[
              { icon: LockOpen, label: "Sem fidelidade" },
              { icon: Zap, label: "Ativação rápida" },
              { icon: MessageCircle, label: "Suporte WhatsApp" },
            ].map(({ icon: Icon, label }) => (
              <span key={label} className="flex items-center gap-1.5 text-xs font-body text-muted-foreground">
                <Icon className="w-4 h-4 text-primary" aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
        </section>

        {/* Rodapé com links */}
        <footer
          className="space-y-3 pt-2 text-center"
          style={{ paddingBottom: "max(2rem, env(safe-area-inset-bottom, 2rem))" }}
        >
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2" aria-label="Links do site">
            <Link to="/" className="flex min-h-[44px] items-center text-sm font-body text-muted-foreground hover:text-foreground">
              Programação esportiva
            </Link>
            <Link to="/filmes-e-series" className="flex min-h-[44px] items-center text-sm font-body text-muted-foreground hover:text-foreground">
              Filmes e Séries
            </Link>
            <a
              href={waLink("Olá! Preciso de ajuda com o Brito Solutions TV 📺")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] items-center text-sm font-body text-muted-foreground hover:text-foreground"
            >
              Suporte no WhatsApp
            </a>
          </nav>
          <p className="text-xs font-body text-muted-foreground/60">
            © {new Date().getFullYear()} Brito Solutions TV
          </p>
        </footer>
      </main>

      {/* Sticky CTA */}
      <div
        className={`fixed bottom-0 left-0 right-0 z-50 border-t border-border/10 bg-background/90 px-4 py-3 backdrop-blur-xl transition-all duration-300 ${showSticky ? "translate-y-0 opacity-100" : "translate-y-full opacity-0 pointer-events-none"}`}
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0.75rem))" }}
      >
        <a
          href={ctaUrl}
          onClick={() => trackCta("sticky")}
          target="_blank"
          rel="noopener noreferrer"
          className="mx-auto flex min-h-[52px] w-full max-w-xl items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-base font-bold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:brightness-110"
        >
          <MessageCircle className="w-5 h-5" />
          Assinar agora · R$ 35/mês
        </a>
      </div>
    </div>
  );
};

export default Assinar;
