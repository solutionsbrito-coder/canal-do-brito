import { CalendarX2, Clapperboard, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";

interface Props {
  onSeeTomorrow?: () => void;
  /** Quantidade de jogos amanhã (para o texto do botão). */
  tomorrowCount?: number;
  isToday?: boolean;
  /** Deslocamento do dia exibido (-1 ontem, 0 hoje, 1 amanhã, >1 futuro). */
  dayOffset?: number;
  onSeeToday?: () => void;
}

const goToMovies = () => {
  try {
    window.dispatchEvent(new CustomEvent("nav-tab-change", { detail: "novidades" }));
  } catch {
    /* noop */
  }
};

export const EmptyDayState = ({ onSeeTomorrow, tomorrowCount = 0, isToday = true, dayOffset = 0, onSeeToday }: Props) => (
  <div
    className="text-center py-14 px-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] md:max-w-[560px] md:mx-auto"
    role="status"
  >
    <div
      className="mx-auto w-14 h-14 rounded-full flex items-center justify-center mb-4"
      style={{ background: "rgba(0,255,135,0.08)", border: "1px solid rgba(0,255,135,0.2)" }}
    >
      <CalendarX2 className="w-6 h-6 text-[#00ff87]" aria-hidden />
    </div>
    <p className="text-white font-semibold text-[16px]">
      {dayOffset === 1
        ? "A agenda de amanhã ainda não foi publicada."
        : dayOffset > 1
          ? "A agenda deste dia ainda não foi publicada."
          : dayOffset < 0
            ? "Nenhum jogo registrado ontem."
            : "Nenhuma programação com transmissão confirmada para hoje."}
    </p>
    <p className="text-white/70 text-[13px] mt-1.5 max-w-[320px] mx-auto">
      {dayOffset >= 1
        ? "A programação é publicada diariamente. Volte mais tarde ou veja a agenda de hoje."
        : "Só mostramos jogos com canal confirmado. A agenda é atualizada diariamente — enquanto isso, aproveite os filmes e séries."}
    </p>
    <div className="mt-5 flex flex-col sm:flex-row gap-2 justify-center">
      {onSeeToday && !isToday && (
        <button
          onClick={onSeeToday}
          className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00ff87] text-[#07080a] text-sm font-bold active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          Ver agenda de hoje
        </button>
      )}
      {onSeeTomorrow && (
        <button
          onClick={onSeeTomorrow}
          className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00ff87] text-[#07080a] text-sm font-bold active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          Ver programação de amanhã{tomorrowCount > 0 ? ` (${tomorrowCount})` : ""} →
        </button>
      )}
      <button
        onClick={goToMovies}
        className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-full border border-white/15 text-white/85 text-sm font-semibold hover:bg-white/5 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/60"
      >
        <Clapperboard className="w-4 h-4" aria-hidden />
        Filmes e Séries
      </button>
      <Link
        to="/assinar"
        className="min-h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-full border border-[#00ff87]/30 text-[#00ff87] text-sm font-semibold hover:bg-[#00ff87]/10 active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00ff87]/60"
      >
        <Sparkles className="w-4 h-4" aria-hidden />
        Assinar
      </Link>
    </div>
  </div>
);
