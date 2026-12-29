/**
 * Convite de instalação do PWA — fora do fluxo, dispensável e só
 * depois de engajamento (primeiro lembrete ativado ou segunda
 * visita), nunca no primeiro paint. Dispensar adia por 14 dias.
 */

export const INSTALL_DISMISSED_KEY = "canalbrito:install-dismissed-at:v1";
export const INSTALL_VISITS_KEY = "canalbrito:install-visits:v1";
export const INSTALL_ENGAGED_KEY = "canalbrito:install-engaged:v1";
export const INSTALL_ENGAGED_EVENT = "canalbrito:install-engaged";
/** Visibilidade do convite de instalação (detail: { visible: boolean }). */
export const INSTALL_PROMPT_VISIBILITY_EVENT = "canalbrito:install-prompt-visibility";

// Último estado conhecido: quem monta depois do convite já visível
// (ex.: AgoraButton) lê daqui em vez de esperar o próximo evento.
let installPromptVisible = false;

export function isInstallPromptVisible(): boolean {
  return installPromptVisible;
}

/** Avisa a UI que o convite de instalação apareceu/sumiu. */
export function dispatchInstallPromptVisibility(visible: boolean): void {
  installPromptVisible = visible;
  try {
    window.dispatchEvent(
      new CustomEvent(INSTALL_PROMPT_VISIBILITY_EVENT, { detail: { visible } }),
    );
  } catch {
    /* noop */
  }
}

const DISMISS_SNOOZE_MS = 14 * 24 * 60 * 60_000;

export interface InstallPromptState {
  /** beforeinstallprompt capturado (Chrome/Android) ou iOS com instruções. */
  canInstall: boolean;
  /** Já instalado (display-mode standalone / navigator.standalone). */
  standalone: boolean;
  visits: number;
  engaged: boolean;
  dismissedAt: number | null;
  now: number;
}

export function shouldShowInstallPrompt(state: InstallPromptState): boolean {
  if (!state.canInstall || state.standalone) return false;
  if (state.dismissedAt !== null && state.now - state.dismissedAt < DISMISS_SNOOZE_MS) {
    return false;
  }
  return state.engaged || state.visits >= 2;
}

function readNumber(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function loadInstallVisits(): number {
  return readNumber(INSTALL_VISITS_KEY) ?? 0;
}

/** Conta a visita uma vez por sessão do navegador. Retorna o total. */
export function recordInstallVisit(): number {
  try {
    if (window.sessionStorage.getItem(INSTALL_VISITS_KEY)) return loadInstallVisits();
    window.sessionStorage.setItem(INSTALL_VISITS_KEY, "1");
    const next = loadInstallVisits() + 1;
    window.localStorage.setItem(INSTALL_VISITS_KEY, String(next));
    return next;
  } catch {
    return loadInstallVisits();
  }
}

export function loadInstallEngaged(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_ENGAGED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Marca engajamento (ex.: primeiro lembrete ativado) e avisa a UI. */
export function markInstallEngaged(): void {
  try {
    window.localStorage.setItem(INSTALL_ENGAGED_KEY, "1");
  } catch {
    // Storage indisponível: o evento abaixo ainda vale nesta sessão.
  }
  try {
    window.dispatchEvent(new CustomEvent(INSTALL_ENGAGED_EVENT));
  } catch {
    /* noop */
  }
}

export function loadInstallDismissedAt(): number | null {
  return readNumber(INSTALL_DISMISSED_KEY);
}

export function saveInstallDismissed(now = Date.now()): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(now));
  } catch {
    /* noop */
  }
}

export function isStandaloneDisplay(): boolean {
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export function isIosDevice(): boolean {
  try {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  } catch {
    return false;
  }
}
