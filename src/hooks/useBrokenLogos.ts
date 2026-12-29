import { useEffect, useMemo, useState } from "react";
import type { ChannelMapping } from "./useChannelMappings";

/**
 * Verificador de logos personalizadas (custom_logo_url) no admin.
 *
 * Regra conservadora: uma logo só é marcada como QUEBRADA numa falha
 * definitiva de carregamento da imagem (`img.onerror` — 404, arquivo
 * removido do bucket, URL inválida). Timeout ou rede lenta NÃO marcam
 * como quebrada: o resultado fica "desconhecido" e é tentado de novo na
 * próxima montagem. Resultados definitivos (ok/quebrada) ficam em cache
 * pela sessão, então trocar de aba não refaz as checagens.
 *
 * Somente leitura: nenhuma escrita no banco.
 */

export type LogoCheckResult = "ok" | "broken" | "unknown";

/** Classifica o desfecho de uma tentativa de carregar a imagem. */
export function classifyLogoCheck(
  outcome: "load" | "error" | "timeout",
): LogoCheckResult {
  if (outcome === "load") return "ok";
  if (outcome === "error") return "broken";
  return "unknown"; // timeout nunca condena a logo
}

const TIMEOUT_MS = 8_000;

/** Cache da sessão: só resultados definitivos (ok/quebrada). */
const sessionCache = new Map<string, "ok" | "broken">();

export function checkLogoUrl(url: string): Promise<LogoCheckResult> {
  const cached = sessionCache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const finish = (outcome: "load" | "error" | "timeout") => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const result = classifyLogoCheck(outcome);
      if (result !== "unknown") sessionCache.set(url, result);
      resolve(result);
    };
    const timer = window.setTimeout(() => finish("timeout"), TIMEOUT_MS);
    img.onload = () => finish("load");
    img.onerror = () => finish("error");
    img.src = url;
  });
}

/** Um mapeamento está com a logo quebrada (URL personalizada que falhou)? */
export function mappingLogoBroken(
  mapping: Pick<ChannelMapping, "custom_logo_url"> | null | undefined,
  brokenUrls: ReadonlySet<string>,
): boolean {
  return !!mapping?.custom_logo_url && brokenUrls.has(mapping.custom_logo_url);
}

export function useBrokenLogos(urls: readonly (string | null | undefined)[]) {
  const uniqueUrls = useMemo(
    () => Array.from(new Set(urls.filter((u): u is string => !!u))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [urls.join("\n")],
  );
  const [results, setResults] = useState<Map<string, LogoCheckResult>>(new Map());
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!uniqueUrls.length) {
      setResults(new Map());
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    Promise.all(
      uniqueUrls.map(async (url) => [url, await checkLogoUrl(url)] as const),
    ).then((entries) => {
      if (cancelled) return;
      setResults(new Map(entries));
      setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [uniqueUrls]);

  const brokenUrls = useMemo(
    () =>
      new Set(
        Array.from(results.entries())
          .filter(([, r]) => r === "broken")
          .map(([url]) => url),
      ),
    [results],
  );

  return { brokenUrls, checking, results };
}
