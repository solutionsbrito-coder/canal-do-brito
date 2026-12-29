import { useRef, useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { LoginModal } from "./LoginModal";

/**
 * Rodapé público real (Lote B): navegação para as superfícies do
 * Canal e contato já público na página Assinar. O gesto secreto de
 * segurar o copyright (acesso do admin) continua igual.
 */
const FOOTER_LINKS = [
  { to: "/programacao", label: "Programação" },
  { to: "/meus-jogos", label: "Meus Jogos" },
  { to: "/filmes-e-series", label: "Filmes e Séries" },
  { to: "/assinar", label: "Assinar" },
] as const;

// Mesmo número já publicado na página Assinar (src/pages/Assinar.tsx).
const WHATSAPP_URL = "https://wa.me/5511940759046";

export const PublicFooter = () => {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showLogin, setShowLogin] = useState(false);

  const startHold = useCallback(() => {
    timerRef.current = setTimeout(() => {
      toast.info("Abrindo acesso...");
      setShowLogin(true);
    }, 1500);
  }, []);

  const cancelHold = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const linkClass =
    "inline-flex min-h-11 items-center px-2 text-[13px] font-semibold text-white/70 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/70 rounded-full";

  return (
    <>
      <footer className="border-t border-white/[0.06] px-4 pb-24 pt-6">
        <nav
          className="mx-auto flex max-w-[560px] flex-wrap items-center justify-center gap-x-2 gap-y-1"
          aria-label="Rodapé"
        >
          {FOOTER_LINKS.map((link) => (
            <Link key={link.to} to={link.to} className={linkClass}>
              {link.label}
            </Link>
          ))}
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            WhatsApp
          </a>
        </nav>
        <p className="mt-2 text-center text-xs text-white/55">
          Agenda esportiva, filmes e séries em um só lugar. Horários de Brasília.
        </p>
        <p
          className="mt-3 text-center text-[10px] font-body select-none cursor-default text-foreground/[0.06]"
          onMouseDown={startHold}
          onMouseUp={cancelHold}
          onMouseLeave={cancelHold}
          onTouchStart={startHold}
          onTouchEnd={cancelHold}
        >
          © {new Date().getFullYear()} Canal do Brito
        </p>
      </footer>

      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </>
  );
};
