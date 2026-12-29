import type { ChannelMapping } from "@/hooks/useChannelMappings";

/**
 * Relatório (somente leitura) do bucket de logos — Lote D, item 10.
 *
 * O bucket só cresce: cada upload gera um arquivo novo e o anterior
 * continua lá. Este módulo só IDENTIFICA arquivos não referenciados
 * por nenhum cadastro; apagar é decisão separada, fora deste lote.
 */

export const CHANNEL_LOGOS_BUCKET = "channel-logos";

export type BucketFile = {
  /** Caminho dentro do bucket (ex.: "espn-1730000000000.png"). */
  path: string;
  size: number | null;
  updatedAt: string | null;
};

/** Extrai o caminho no bucket de uma custom_logo_url (null se não for dele). */
export function extractBucketPath(
  customLogoUrl: string | null | undefined,
  bucket: string = CHANNEL_LOGOS_BUCKET,
): string | null {
  if (!customLogoUrl) return null;
  let pathname: string;
  try {
    pathname = new URL(customLogoUrl).pathname;
  } catch {
    pathname = customLogoUrl.split(/[?#]/)[0];
  }
  const marker = `/${bucket}/`;
  const idx = pathname.indexOf(marker);
  if (idx < 0) return null;
  const rest = pathname.slice(idx + marker.length);
  if (!rest) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

export type BucketReport = {
  totalFiles: number;
  totalSize: number;
  referencedFiles: number;
  /** Arquivos que nenhum cadastro referencia, maiores primeiro. */
  unreferenced: BucketFile[];
  unreferencedSize: number;
};

export function buildBucketReport(
  files: readonly BucketFile[],
  mappings: readonly ChannelMapping[],
): BucketReport {
  const referenced = new Set<string>();
  for (const m of mappings) {
    const path = extractBucketPath(m.custom_logo_url);
    if (path) referenced.add(path);
  }
  const unreferenced = files
    .filter((f) => !referenced.has(f.path))
    .sort((a, b) => (b.size ?? 0) - (a.size ?? 0) || a.path.localeCompare(b.path));
  return {
    totalFiles: files.length,
    totalSize: files.reduce((sum, f) => sum + (f.size ?? 0), 0),
    referencedFiles: files.length - unreferenced.length,
    unreferenced,
    unreferencedSize: unreferenced.reduce((sum, f) => sum + (f.size ?? 0), 0),
  };
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
}
