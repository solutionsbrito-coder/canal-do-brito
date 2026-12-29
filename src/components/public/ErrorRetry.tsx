import { AlertCircle, RefreshCw } from "lucide-react";

/**
 * Estado de erro honesto com retry (Lote B): erro de rede não vira
 * "em breve"/vazio. Vazio continua sendo vazio; erro pede nova
 * tentativa e diz o que aconteceu.
 */
export const ErrorRetry = ({
  title,
  message,
  onRetry,
  retrying = false,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}) => (
  <div
    className="rounded-2xl border border-destructive/30 bg-destructive/10 p-6 text-center space-y-3"
    role="alert"
  >
    <AlertCircle className="w-8 h-8 mx-auto text-destructive" aria-hidden />
    <p className="text-base font-bold text-foreground font-body">{title}</p>
    <p className="text-xs text-muted-foreground font-body max-w-xs mx-auto">{message}</p>
    <button
      type="button"
      onClick={onRetry}
      disabled={retrying}
      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#00ff87] px-5 text-sm font-bold text-[#07080a] transition active:scale-95 hover:brightness-110 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
    >
      <RefreshCw className={`w-4 h-4 ${retrying ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
      Tentar novamente
    </button>
  </div>
);
